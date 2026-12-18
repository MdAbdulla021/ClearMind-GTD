import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { AuthGateScreen } from './components/AuthGateScreen';
import { CommandSearchOverlay } from './components/CommandSearchOverlay';
import { InboxView } from './components/InboxView';
import { LockScreen } from './components/LockScreen';
import { MoreView } from './components/MoreView';
import {
  DesktopSidebar,
  FloatingCaptureButton,
  MobileBottomNav,
} from './components/Navigation';
import { NextActionsView } from './components/NextActionsView';
import { ProcessWizard } from './components/ProcessWizard';
import { ProjectsView } from './components/ProjectsView';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { ShareModal } from './components/ShareModal';
import { TodayView } from './components/TodayView';
import { TopSyncBar } from './components/TopSyncBar';
import { WEEKLY_REVIEW_STEPS } from './data/gtdConstants';
import { auth, googleProvider, isFirebaseConfigured } from './firebase';
import { useGoogleIntegrations } from './hooks/useGoogleIntegrations';
import { useGtdStore, type CloudOwner } from './store/useGtdStore';
import type { ShareKind, ShareStats } from './utils/shareVirality';
import type {
  CalendarItemKind,
  EnergyLevel,
  GtdContext,
  MoreSectionId,
  PriorityLevel,
  SomedayCategory,
  TabId,
  TimeEstimate,
} from './types/gtd';
import {
  consumePendingGoogleRedirect,
  extractAuthErrorCode,
  formatGoogleAuthError,
  isAuthDbTimeoutError,
  isEmbeddedIframe,
  isMobileAuthEnvironment,
  markPendingGoogleRedirect,
  resolveAuthUserEmail,
} from './utils/authErrors';
import { isAllowedOwnerUser } from './utils/firestoreSync';
import {
  clearGoogleTokenSession,
  saveGoogleTokenSession,
} from './utils/googleApi';
import {
  DEFAULT_FREQUENT_PLACES,
  loadFrequentPlaces,
  saveFrequentPlaces,
} from './utils/googleLinks';
import { getProjectsMissingNextAction } from './utils/gtdLogic';
import {
  DEFAULT_REMINDER_SCHEDULE,
  dismissPostMeetingTrigger,
  getEffectiveWeeklyReviewProgress,
  loadHookMomentum,
  loadReminderSchedule,
  parseWebShareParams,
  recordClarifiedMomentum,
  recordWeeklyReviewMomentum,
  saveReminderSchedule,
  type HookMomentumState,
  type HookReminderSchedule,
} from './utils/hookEngine';
import {
  INITIAL_NAV_SNAPSHOT,
  buildBrowserNavState,
  canPopToTargetSnapshot,
  isClearMindHistoryState,
  pushNavSnapshot,
  type AppNavSnapshot,
} from './utils/navHistory';
import {
  clearLockConfig,
  isSessionUnlocked,
  loadLockConfig,
  saveLockConfig,
  setSessionUnlocked,
  sha256Hex,
  verifyPassphrase,
  type LockConfig,
} from './utils/privacyLock';

const GUEST_MODE_SESSION_KEY = 'clearmind_guest_mode_v1';

function readInitialGuestMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(GUEST_MODE_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [cloudOwner, setCloudOwner] = useState<CloudOwner | null>(null);
  const [guestMode, setGuestMode] = useState<boolean>(readInitialGuestMode);
  const [shareKind, setShareKind] = useState<ShareKind | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [canUseRedirectFallback, setCanUseRedirectFallback] = useState(false);
  const [suggestedLocalhostUrl, setSuggestedLocalhostUrl] = useState<string | undefined>(
    undefined
  );
  const [redirectTokenNonce, setRedirectTokenNonce] = useState(0);

  useEffect(() => {
    if (consumePendingGoogleRedirect()) {
      void getRedirectResult(auth)
        .then((result) => {
          if (result?.user) {
            const cred = GoogleAuthProvider.credentialFromResult(result);
            if (cred?.accessToken) {
              saveGoogleTokenSession(result.user.uid, {
                accessToken: cred.accessToken,
                email: result.user.email || '',
              });
              setRedirectTokenNonce((n) => n + 1);
            }
          }
        })
        .catch((err) => {
          const formatted = formatGoogleAuthError(err);
          if (!formatted.isCancelled && formatted.message) {
            setAuthError(formatted.message);
            setCanUseRedirectFallback(false);
            setSuggestedLocalhostUrl(formatted.suggestedLocalhostUrl);
          }
        });
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setCloudOwner(null);
        setAuthReady(true);
        return;
      }

      const email = resolveAuthUserEmail(user);

      if (!isAllowedOwnerUser(email, user.emailVerified)) {
        await signOut(auth);
        setCloudOwner(null);
        setAuthError('Please verify your Google account email to sign in.');
        setCanUseRedirectFallback(false);
        setSuggestedLocalhostUrl(undefined);
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      setCanUseRedirectFallback(false);
      setSuggestedLocalhostUrl(undefined);
      try {
        window.sessionStorage.removeItem(GUEST_MODE_SESSION_KEY);
      } catch {
        // Ignore storage errors in restricted contexts.
      }
      setGuestMode(false);
      setCloudOwner({
        uid: user.uid,
        email,
      });
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  const activeOwner = useMemo<CloudOwner | null>(() => {
    if (cloudOwner) return cloudOwner;
    if (guestMode) {
      return {
        uid: 'guest_local',
        email: 'Local Demo (this device)',
        isGuest: true,
      };
    }
    return null;
  }, [cloudOwner, guestMode]);

  const gtd = useGtdStore(activeOwner);
  const { store, syncStatus, syncError, retrySync } = gtd;

  const weeklyReviewProgress = useMemo(
    () => getEffectiveWeeklyReviewProgress(store),
    [store]
  );

  const shareStats = useMemo<ShareStats>(
    () => ({
      completedActions: store.nextActions.filter((a) => a.completed).length,
      activeProjects: store.projects.filter((p) => p.status === 'active').length,
      reviewStepsCompleted: weeklyReviewProgress.completedCount,
      totalReviewSteps: weeklyReviewProgress.totalCount,
      hideActivityStats: !activeOwner,
    }),
    [
      activeOwner,
      store.nextActions,
      store.projects,
      weeklyReviewProgress.completedCount,
      weeklyReviewProgress.totalCount,
    ]
  );

  const [lockConfig, setLockConfig] = useState<LockConfig | null>(null);
  const [unlocked, setUnlocked] = useState<boolean>(true);

  useEffect(() => {
    if (!activeOwner) {
      setLockConfig(null);
      setUnlocked(true);
      return;
    }
    const cfg = loadLockConfig(activeOwner.uid);
    setLockConfig(cfg);
    setUnlocked(cfg?.enabled ? isSessionUnlocked(activeOwner.uid) : true);
  }, [activeOwner]);

  const [nav, setNav] = useState<AppNavSnapshot>(INITIAL_NAV_SNAPSHOT);
  const [captureVoiceMode, setCaptureVoiceMode] = useState(false);
  const [captureInitialText, setCaptureInitialText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [guestGooglePrompt, setGuestGooglePrompt] = useState<
    'Google Calendar' | 'Google Tasks' | null
  >(null);
  const [frequentPlaces, setFrequentPlaces] = useState<string[]>(DEFAULT_FREQUENT_PLACES);
  const [momentum, setMomentum] = useState<HookMomentumState>(() => loadHookMomentum());
  const [reminderSchedule, setReminderSchedule] = useState<HookReminderSchedule>(
    DEFAULT_REMINDER_SCHEDULE
  );
  const handledShareRef = useRef(false);
  const navStackRef = useRef<AppNavSnapshot[]>([INITIAL_NAV_SNAPSHOT]);
  const navIndexRef = useRef<number>(0);
  const navRef = useRef<AppNavSnapshot>(nav);
  navRef.current = nav;

  const isLocked = Boolean(lockConfig?.enabled && !unlocked);
  const workspaceActive = Boolean(activeOwner && !isLocked);

  useEffect(() => {
    if (!activeOwner) {
      setFrequentPlaces(DEFAULT_FREQUENT_PLACES);
      setMomentum(loadHookMomentum());
      setReminderSchedule(DEFAULT_REMINDER_SCHEDULE);
      return;
    }
    setFrequentPlaces(loadFrequentPlaces(activeOwner.uid));
    setMomentum(loadHookMomentum(activeOwner.uid));
    setReminderSchedule(loadReminderSchedule(activeOwner.uid));
  }, [activeOwner]);

  const google = useGoogleIntegrations({
    cloudOwner,
    workspaceActive: Boolean(cloudOwner && !isLocked),
    gtd,
    redirectTokenNonce,
  });

  // Sync browser History API with in-app navigation so mobile Back steps between tabs/modals instead of exiting
  useEffect(() => {
    if (!workspaceActive || typeof window === 'undefined') {
      navStackRef.current = [INITIAL_NAV_SNAPSHOT];
      navIndexRef.current = 0;
      setNav(INITIAL_NAV_SNAPSHOT);
      setCaptureVoiceMode(false);
      return;
    }

    navStackRef.current = [INITIAL_NAV_SNAPSHOT];
    navIndexRef.current = 0;
    setNav(INITIAL_NAV_SNAPSHOT);
    setCaptureVoiceMode(false);
    window.history.replaceState(
      buildBrowserNavState(0, INITIAL_NAV_SNAPSHOT),
      '',
      window.location.href
    );

    const handlePopState = (event: PopStateEvent) => {
      if (isClearMindHistoryState(event.state)) {
        const nextIdx = Math.max(0, event.state.index);
        const nextStack = navStackRef.current.slice(0, nextIdx + 1);
        nextStack[nextIdx] = event.state.snapshot;
        navStackRef.current = nextStack;
        navIndexRef.current = nextIdx;
        setNav(event.state.snapshot);
        setCaptureVoiceMode(false);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [workspaceActive, activeOwner?.uid]);

  const navigateTo = useCallback(
    (
      patch: Partial<AppNavSnapshot>,
      options?: { voiceMode?: boolean }
    ) => {
      const next: AppNavSnapshot = { ...navRef.current, ...patch };
      const res = pushNavSnapshot(
        navStackRef.current,
        navIndexRef.current,
        next
      );
      if (res.pushed) {
        navStackRef.current = res.stack;
        navIndexRef.current = res.index;
        setNav(next);
        if (typeof window !== 'undefined') {
          window.history.pushState(
            buildBrowserNavState(res.index, next),
            '',
            window.location.href
          );
        }
      }
      setCaptureVoiceMode(Boolean(options?.voiceMode && next.captureOpen));
    },
    []
  );

  const popOrNavigateTo = useCallback(
    (target: AppNavSnapshot) => {
      if (
        typeof window !== 'undefined' &&
        canPopToTargetSnapshot(
          navStackRef.current,
          navIndexRef.current,
          target
        ) &&
        isClearMindHistoryState(window.history.state) &&
        window.history.state.index === navIndexRef.current
      ) {
        window.history.back();
        return;
      }

      // Replace current entry cleanly when closing an overlay without a clean parent entry
      const nextStack = [...navStackRef.current];
      nextStack[navIndexRef.current] = target;
      navStackRef.current = nextStack;
      setNav(target);
      setCaptureVoiceMode(false);
      if (typeof window !== 'undefined') {
        window.history.replaceState(
          buildBrowserNavState(navIndexRef.current, target),
          '',
          window.location.href
        );
      }
    },
    []
  );

  const missingActionProjectsCount = useMemo(
    () =>
      getProjectsMissingNextAction(store.projects, store.nextActions).length,
    [store.projects, store.nextActions]
  );

  const openWaitingCount = useMemo(
    () => store.waitingFor.filter((w) => !w.completed).length,
    [store.waitingFor]
  );

  const endowedReviewStepIds = weeklyReviewProgress.endowedStepIds;

  useEffect(() => {
    if (!guestGooglePrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setGuestGooglePrompt(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [guestGooglePrompt]);

  // Ingest PWA Web Share Target parameters into ClearMind Inbox cleanly
  useEffect(() => {
    if (!workspaceActive || handledShareRef.current || typeof window === 'undefined') {
      return;
    }
    const shared = parseWebShareParams(window.location.search);
    if (!shared) return;
    handledShareRef.current = true;
    gtd.addToInbox(shared.text, shared.notes, undefined, {
      source: 'web-share',
      sharedUrl: shared.sharedUrl,
      detectedLocation: shared.detectedLocation,
    });
    const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
    window.history.replaceState(
      buildBrowserNavState(navIndexRef.current, navRef.current),
      '',
      cleanUrl
    );
    navigateTo({ activeTab: 'inbox' });
  }, [workspaceActive, gtd, navigateTo]);

  // Desktop keyboard shortcuts: N = Quick Capture, V = Voice Capture, P = Process Inbox, / or Cmd+K = Search
  useEffect(() => {
    if (!activeOwner || isLocked) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (nav.captureOpen || nav.processOpen || nav.mindSweepOpen || searchOpen) return;

      if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setCaptureInitialText('');
        navigateTo({ captureOpen: true }, { voiceMode: false });
      } else if (e.key === 'v' || e.key === 'V') {
        e.preventDefault();
        setCaptureInitialText('');
        navigateTo({ captureOpen: true }, { voiceMode: true });
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        navigateTo({ processOpen: true });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeOwner,
    isLocked,
    nav.captureOpen,
    nav.processOpen,
    nav.mindSweepOpen,
    searchOpen,
    navigateTo,
  ]);

  const handleGoogleSignIn = async () => {
    if (!isFirebaseConfigured) {
      setAuthError(
        'Firebase client configuration is missing. Update firebase-applet-config.json or set VITE_FIREBASE_* environment variables.'
      );
      return;
    }

    setAuthError(null);
    setCanUseRedirectFallback(false);
    setSuggestedLocalhostUrl(undefined);

    try {
      let result;
      try {
        result = await signInWithPopup(auth, googleProvider);
      } catch (firstError: unknown) {
        const firstCode = extractAuthErrorCode(firstError);
        if (isAuthDbTimeoutError(firstError) || firstCode === 'auth/internal-error') {
          await setPersistence(auth, browserLocalPersistence).catch(() => {});
          result = await signInWithPopup(auth, googleProvider);
        } else {
          throw firstError;
        }
      }
      const user = result.user;
      const email = resolveAuthUserEmail(user);
      if (!isAllowedOwnerUser(email, user.emailVerified)) {
        await signOut(auth);
        setAuthError('Please verify your Google account email to sign in.');
      }
    } catch (error: unknown) {
      const formatted = formatGoogleAuthError(error);
      if (formatted.isCancelled) {
        return;
      }

      const inIframe = isEmbeddedIframe();
      const isMobile = isMobileAuthEnvironment();
      if (
        !inIframe &&
        isMobile &&
        formatted.suggestRedirect
      ) {
        try {
          markPendingGoogleRedirect();
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectError: unknown) {
          const redirectFormatted = formatGoogleAuthError(redirectError);
          if (!redirectFormatted.isCancelled) {
            setAuthError(redirectFormatted.message);
            setSuggestedLocalhostUrl(redirectFormatted.suggestedLocalhostUrl);
          }
          return;
        }
      }

      setAuthError(formatted.message);
      setCanUseRedirectFallback(formatted.suggestRedirect);
      setSuggestedLocalhostUrl(formatted.suggestedLocalhostUrl);
    }
  };

  const handleGoogleRedirectSignIn = async () => {
    if (isEmbeddedIframe()) {
      setAuthError(
        'Redirect sign-in cannot run inside an embedded frame. Open the app in a new tab or allow pop-ups.'
      );
      return;
    }
    setAuthError(null);
    try {
      markPendingGoogleRedirect();
      await signInWithRedirect(auth, googleProvider);
    } catch (error: unknown) {
      const formatted = formatGoogleAuthError(error);
      if (!formatted.isCancelled) {
        setAuthError(formatted.message);
        setSuggestedLocalhostUrl(formatted.suggestedLocalhostUrl);
      }
    }
  };

  const handleTryGuestDemo = () => {
    setAuthError(null);
    setCanUseRedirectFallback(false);
    setSuggestedLocalhostUrl(undefined);
    try {
      window.sessionStorage.setItem(GUEST_MODE_SESSION_KEY, '1');
    } catch {
      // Ignore storage errors in restricted contexts.
    }
    setGuestMode(true);
  };

  const handleSignOut = async () => {
    if (cloudOwner) {
      clearGoogleTokenSession(cloudOwner.uid);
    }
    setCaptureVoiceMode(false);
    try {
      window.sessionStorage.removeItem(GUEST_MODE_SESSION_KEY);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
    setGuestMode(false);
    if (cloudOwner) {
      await signOut(auth);
      setCloudOwner(null);
    }
  };

  // Coordinated GTD + Google Calendar / Tasks action handlers
  const handleAddCalendarEvent = (
    ev: {
      title: string;
      dateISO: string;
      timeLabel?: string;
      kind: CalendarItemKind;
      location?: string;
    },
    alsoAddToGoogle?: boolean
  ) => {
    const created = gtd.addCalendarEvent(ev);
    if (alsoAddToGoogle) {
      void google.pushCalendarEvent(created.id, ev);
    }
  };

  const handleDeleteCalendarEvent = (id: string) => {
    const target = store.calendar.find((c) => c.id === id);
    gtd.deleteCalendarEvent(id);
    if (target) {
      void google.removeRemoteCalendarEvent(target);
    }
  };

  const handleDeleteInboxItem = (id: string) => {
    const target = store.inbox.find((i) => i.id === id);
    gtd.deleteInboxItem(id);
    void google.completeSourceInboxTaskIfConfigured(target);
  };

  const bumpClarifiedMomentum = (isTwoMinWin = false) => {
    setMomentum(recordClarifiedMomentum(activeOwner?.uid, isTwoMinWin));
  };

  const handleSaveFrequentPlaces = (nextPlaces: string[]) => {
    const saved = saveFrequentPlaces(activeOwner?.uid, nextPlaces);
    setFrequentPlaces(saved);
  };

  const handleSaveReminderSchedule = (nextSchedule: HookReminderSchedule) => {
    const saved = saveReminderSchedule(activeOwner?.uid, nextSchedule);
    setReminderSchedule(saved);
  };

  const handleFinishWeeklyReview = () => {
    gtd.finishWeeklyReview();
    setMomentum(recordWeeklyReviewMomentum(activeOwner?.uid));
  };

  const handleProcessTrash = (inboxId: string) => {
    const target = store.inbox.find((i) => i.id === inboxId);
    gtd.processInboxToTrash(inboxId);
    bumpClarifiedMomentum(false);
    void google.completeSourceInboxTaskIfConfigured(target);
  };

  const handleProcessSomeday = (
    inboxId: string,
    title: string,
    category: SomedayCategory,
    notes?: string,
    keepVoiceNote?: boolean
  ) => {
    const target = store.inbox.find((i) => i.id === inboxId);
    gtd.processInboxToSomeday(inboxId, title, category, notes, keepVoiceNote);
    bumpClarifiedMomentum(false);
    void google.completeSourceInboxTaskIfConfigured(target);
  };

  const handleProcessTickler = (
    inboxId: string,
    title: string,
    targetDateISO: string,
    notes?: string,
    keepVoiceNote?: boolean,
    alsoAddCalendar?: boolean
  ) => {
    const target = store.inbox.find((i) => i.id === inboxId);
    const created = gtd.processInboxToTickler(
      inboxId,
      title,
      targetDateISO,
      notes,
      keepVoiceNote
    );
    bumpClarifiedMomentum(false);
    void google.completeSourceInboxTaskIfConfigured(target);
    if (alsoAddCalendar) {
      void google.pushTicklerReminderToCalendar(
        created.id,
        created.title,
        created.targetDateISO,
        created.notes
      );
    }
  };

  const handleProcessReference = (
    inboxId: string,
    title: string,
    tag: string,
    content: string,
    keepVoiceNote?: boolean
  ) => {
    const target = store.inbox.find((i) => i.id === inboxId);
    gtd.processInboxToReference(inboxId, title, tag, content, keepVoiceNote);
    bumpClarifiedMomentum(false);
    void google.completeSourceInboxTaskIfConfigured(target);
  };

  const handleProcessTwoMin = (
    inboxId: string,
    completedActionTitle: string,
    projectId?: string,
    keepVoiceNote?: boolean
  ) => {
    const target = store.inbox.find((i) => i.id === inboxId);
    gtd.processInboxDoNowTwoMin(
      inboxId,
      completedActionTitle,
      projectId,
      keepVoiceNote
    );
    bumpClarifiedMomentum(true);
    void google.completeSourceInboxTaskIfConfigured(target);
  };

  const handleProcessDelegate = (
    inboxId: string,
    title: string,
    person: string,
    notes?: string,
    projectId?: string,
    keepVoiceNote?: boolean
  ) => {
    const target = store.inbox.find((i) => i.id === inboxId);
    gtd.processInboxToWaitingFor(
      inboxId,
      title,
      person,
      notes,
      projectId,
      keepVoiceNote
    );
    bumpClarifiedMomentum(false);
    void google.completeSourceInboxTaskIfConfigured(target);
  };

  const handleProcessDeferCalendar = (
    inboxId: string,
    ev: {
      title: string;
      dateISO: string;
      timeLabel?: string;
      kind: CalendarItemKind;
      location?: string;
    },
    alsoAddToGoogle?: boolean
  ) => {
    const target = store.inbox.find((i) => i.id === inboxId);
    const created = gtd.processInboxToCalendar(inboxId, ev);
    bumpClarifiedMomentum(false);
    void google.completeSourceInboxTaskIfConfigured(target);
    if (alsoAddToGoogle) {
      void google.pushCalendarEvent(created.id, ev);
    }
  };

  const handleProcessDeferNextAction = (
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
    keepVoiceNote?: boolean
  ) => {
    const target = store.inbox.find((i) => i.id === inboxId);
    const created = gtd.processInboxToNextAction(
      inboxId,
      action,
      keepVoiceNote
    );
    bumpClarifiedMomentum(false);
    void google.completeSourceInboxTaskIfConfigured(target);
    void google.pushNewNextAction(created);
  };

  const handleAddNextAction = (action: {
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
  }) => {
    const created = gtd.addNextAction(action);
    void google.pushNewNextAction(created);
  };

  const handleToggleNextActionComplete = (id: string) => {
    const target = store.nextActions.find((a) => a.id === id);
    gtd.toggleNextActionComplete(id);
    if (target) {
      void google.syncNextActionCompletion(target, !target.completed);
    }
  };

  const handleDeleteNextAction = (id: string) => {
    const target = store.nextActions.find((a) => a.id === id);
    gtd.deleteNextAction(id);
    if (target) {
      void google.removeRemoteNextAction(target);
    }
  };

  const handleAddTickler = (
    title: string,
    targetDateISO: string,
    notes?: string,
    alsoAddCalendar?: boolean
  ) => {
    const created = gtd.addTicklerItem(title, targetDateISO, notes);
    if (alsoAddCalendar) {
      void google.pushTicklerReminderToCalendar(
        created.id,
        created.title,
        created.targetDateISO,
        created.notes
      );
    }
  };

  const handleDeleteTickler = (id: string) => {
    const target = store.tickler.find((t) => t.id === id);
    gtd.deleteTicklerItem(id);
    if (target) {
      void google.removeRemoteTicklerReminder(target);
    }
  };

  const handleUnlockAttempt = async (passphrase: string): Promise<boolean> => {
    if (!lockConfig?.hash) {
      setUnlocked(true);
      return true;
    }
    const ok = await verifyPassphrase(passphrase, lockConfig.hash);
    if (ok && activeOwner) {
      setSessionUnlocked(true, activeOwner.uid);
      setUnlocked(true);
    }
    return ok;
  };

  const handleEnableLock = async (passphrase: string, hint?: string) => {
    if (!activeOwner) return;
    const hash = await sha256Hex(passphrase);
    const nextConfig: LockConfig = {
      enabled: true,
      hash,
      hint,
      updatedAt: new Date().toISOString(),
    };
    saveLockConfig(nextConfig, activeOwner.uid);
    setLockConfig(nextConfig);
    setSessionUnlocked(true, activeOwner.uid);
    setUnlocked(true);
  };

  const handleChangeLock = async (
    currentPassphrase: string,
    newPassphrase: string,
    hint?: string
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    if (!lockConfig?.hash) {
      return { ok: false, error: 'Privacy Lock is not configured.' };
    }
    const valid = await verifyPassphrase(currentPassphrase, lockConfig.hash);
    if (!valid) {
      return { ok: false, error: 'Current PIN or passphrase is incorrect.' };
    }
    await handleEnableLock(newPassphrase, hint);
    return { ok: true };
  };

  const handleDisableLock = async (
    currentPassphrase: string
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    if (!activeOwner) {
      return { ok: false, error: 'Not signed in.' };
    }
    if (!lockConfig?.hash) {
      clearLockConfig(activeOwner.uid);
      setLockConfig(null);
      setUnlocked(true);
      return { ok: true };
    }
    const valid = await verifyPassphrase(currentPassphrase, lockConfig.hash);
    if (!valid) {
      return { ok: false, error: 'Current PIN or passphrase is incorrect.' };
    }
    clearLockConfig(activeOwner.uid);
    setLockConfig(null);
    setUnlocked(true);
    return { ok: true };
  };

  const handleLockNow = () => {
    if (!lockConfig?.enabled || !activeOwner) return;
    setSessionUnlocked(false, activeOwner.uid);
    setUnlocked(false);
  };

  const handleSelectTab = (tab: TabId) => {
    if (tab === 'projects') {
      if (nav.activeTab === 'projects' && nav.mobileProjectDetail) {
        popOrNavigateTo({
          ...nav,
          mobileProjectDetail: false,
          captureOpen: false,
          processOpen: false,
          mindSweepOpen: false,
        });
        return;
      }
      navigateTo({
        activeTab: 'projects',
        mobileProjectDetail: false,
        captureOpen: false,
        processOpen: false,
        mindSweepOpen: false,
      });
      return;
    }

    if (tab === 'more') {
      if (nav.activeTab === 'more' && nav.moreSection !== 'hub') {
        popOrNavigateTo({
          ...nav,
          activeTab: 'more',
          moreSection: 'hub',
          captureOpen: false,
          processOpen: false,
          mindSweepOpen: false,
        });
        return;
      }
      navigateTo({
        activeTab: 'more',
        moreSection: 'hub',
        captureOpen: false,
        processOpen: false,
        mindSweepOpen: false,
      });
      return;
    }

    navigateTo({
      activeTab: tab,
      captureOpen: false,
      processOpen: false,
      mindSweepOpen: false,
    });
  };

  const handlePromoteSomeday = (somedayId: string) => {
    const newId = gtd.promoteSomedayToProject(somedayId);
    if (newId) {
      navigateTo({
        activeTab: 'projects',
        selectedProjectId: newId,
        mobileProjectDetail: true,
      });
    }
  };

  const handleJump = (tab: TabId, nextMoreSection?: MoreSectionId) => {
    navigateTo({
      activeTab: tab,
      moreSection: tab === 'more' ? nextMoreSection || 'hub' : nav.moreSection,
      mobileProjectDetail: tab === 'projects' ? false : nav.mobileProjectDetail,
      captureOpen: false,
      processOpen: false,
      mindSweepOpen: false,
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#000000] text-[#F5F5F5] flex items-center justify-center p-4">
        <div className="text-center space-y-2.5">
          <img
            src="/favicon.ico"
            alt="ClearMind GTD"
            className="w-12 h-12 rounded-2xl object-cover mx-auto border border-[#262626]"
          />
          <p className="text-sm font-medium text-[#F5F5F5]">ClearMind GTD</p>
          <p className="text-xs text-[#A3A3A3]">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (!activeOwner) {
    return (
      <>
        <AuthGateScreen
          onSignIn={handleGoogleSignIn}
          onSignInRedirect={
            canUseRedirectFallback ? handleGoogleRedirectSignIn : undefined
          }
          onTryGuestDemo={handleTryGuestDemo}
          onShareApp={() => setShareKind('app')}
          errorMessage={authError}
          suggestedLocalhostUrl={suggestedLocalhostUrl}
          isFirebaseConfigured={isFirebaseConfigured}
        />
        <ShareModal
          open={shareKind !== null}
          kind={shareKind ?? 'app'}
          stats={shareStats}
          onClose={() => setShareKind(null)}
        />
      </>
    );
  }

  if (isLocked) {
    return <LockScreen hint={lockConfig?.hint} onUnlock={handleUnlockAttempt} />;
  }

  return (
    <div className="min-h-screen bg-[#000000] text-[#F5F5F5]">
      <DesktopSidebar
        activeTab={nav.activeTab}
        activeMoreSection={nav.moreSection}
        onSelectTab={handleSelectTab}
        onOpenCapture={() => {
          setCaptureInitialText('');
          navigateTo({ captureOpen: true }, { voiceMode: false });
        }}
        onOpenVoiceCapture={() => {
          setCaptureInitialText('');
          navigateTo({ captureOpen: true }, { voiceMode: true });
        }}
        onOpenProcess={() => navigateTo({ processOpen: true })}
        onSelectMoreSection={(section) =>
          navigateTo({ activeTab: 'more', moreSection: section })
        }
        inboxCount={store.inbox.length}
        missingActionProjectsCount={missingActionProjectsCount}
        waitingCount={openWaitingCount}
        lockEnabled={Boolean(lockConfig?.enabled)}
        onLockNow={handleLockNow}
      />

      <div className="md:pl-64">
        <TopSyncBar
          syncStatus={syncStatus}
          syncError={syncError}
          onRetrySync={retrySync}
          userEmail={activeOwner.email}
          isGuest={Boolean(activeOwner.isGuest)}
          onSignInFromGuest={() => void handleGoogleSignIn()}
          onShareApp={() => setShareKind('app')}
          onOpenSearch={() => setSearchOpen(true)}
          lockEnabled={Boolean(lockConfig?.enabled)}
          onLockNow={handleLockNow}
          onSignOut={() => void handleSignOut()}
        />

        <main className="pb-28 md:pb-28">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
            {nav.activeTab === 'today' && (
              <TodayView
                calendar={store.calendar}
                nextActions={store.nextActions}
                projects={store.projects}
                inbox={store.inbox}
                waitingFor={store.waitingFor}
                someday={store.someday}
                tickler={store.tickler}
                weeklyReview={store.weeklyReview}
                momentum={momentum}
                dismissedPostMeetingIds={reminderSchedule.dismissedPostMeetingIds}
                onDismissPostMeeting={(eventId) =>
                  setReminderSchedule(dismissPostMeetingTrigger(activeOwner.uid, eventId))
                }
                onCapturePostMeeting={(title) => {
                  setCaptureInitialText(`Follow up from "${title}": `);
                  navigateTo({ captureOpen: true }, { voiceMode: false });
                }}
                onDelegatePostMeeting={(title) => {
                  setCaptureInitialText(`Waiting on after "${title}": `);
                  navigateTo({ activeTab: 'more', moreSection: 'waiting' });
                }}
                onToggleActionComplete={handleToggleNextActionComplete}
                onAddCalendarEvent={handleAddCalendarEvent}
                onDeleteCalendarEvent={handleDeleteCalendarEvent}
                onGoToInbox={() => navigateTo({ activeTab: 'inbox' })}
                onStartProcess={() => navigateTo({ processOpen: true })}
                onNavigateTab={handleJump}
                onBlockWeeklyReview={() => google.blockWeeklyReviewOnCalendar(30, 7)}
                googleConnected={google.connected}
                googleConnecting={google.connecting}
                googleCalendarEnabled={google.config.calendarEnabled}
                googleCalendarLookaheadDays={google.config.calendarLookaheadDays}
                googleSyncState={google.syncState}
                googleSyncError={google.syncError}
                googleErrorHelpUrl={google.errorHelpUrl}
                onConnectGoogle={() =>
                  activeOwner.isGuest
                    ? setGuestGooglePrompt('Google Calendar')
                    : void google.connect()
                }
                onSyncGoogleCalendar={() => void google.syncNow('calendar')}
              />
            )}

            {nav.activeTab === 'inbox' && (
              <InboxView
                inbox={store.inbox}
                ownerUid={activeOwner.uid}
                clarifiedThisWeek={momentum.clarifiedThisWeek}
                mindSweepOpen={nav.mindSweepOpen}
                onOpenMindSweep={() => navigateTo({ mindSweepOpen: true })}
                onCloseMindSweep={() =>
                  popOrNavigateTo({ ...nav, mindSweepOpen: false })
                }
                onAddToInbox={gtd.addToInbox}
                onAddManyToInbox={gtd.addManyToInbox}
                onDeleteInboxItem={handleDeleteInboxItem}
                onStartProcess={() => navigateTo({ processOpen: true })}
                onBlockWeeklyReview={() => google.blockWeeklyReviewOnCalendar(30, 7)}
                onOpenTickler={() => handleJump('more', 'tickler')}
                onShareInboxZero={() => setShareKind('inbox-zero')}
                googleConnected={google.connected}
                googleConnecting={google.connecting}
                googleTasksInboxEnabled={google.config.tasksInboxEnabled}
                googleSyncState={google.syncState}
                googleSyncError={google.syncError}
                googleErrorHelpUrl={google.errorHelpUrl}
                onConnectGoogle={() =>
                  activeOwner.isGuest
                    ? setGuestGooglePrompt('Google Tasks')
                    : void google.connect()
                }
                onSyncGoogleTasks={() => void google.syncNow('tasks')}
              />
            )}

            {nav.activeTab === 'next' && (
              <NextActionsView
                nextActions={store.nextActions}
                projects={store.projects}
                frequentPlaces={frequentPlaces}
                onToggleComplete={handleToggleNextActionComplete}
                onDeleteAction={handleDeleteNextAction}
                onAddAction={handleAddNextAction}
                googleConnected={google.connected}
                googleConnecting={google.connecting}
                googleTasksNextEnabled={google.config.tasksNextActionsEnabled}
                googleSyncState={google.syncState}
                googleSyncError={google.syncError}
                googleErrorHelpUrl={google.errorHelpUrl}
                onConnectGoogle={() =>
                  activeOwner.isGuest
                    ? setGuestGooglePrompt('Google Tasks')
                    : void google.connect()
                }
                onSyncGoogleTasks={() => void google.syncNow('tasks')}
              />
            )}

            {nav.activeTab === 'projects' && (
              <ProjectsView
                projects={store.projects}
                nextActions={store.nextActions}
                areas={store.horizons.areas20k}
                ownerUid={activeOwner.uid}
                selectedProjectId={nav.selectedProjectId}
                mobileShowDetail={nav.mobileProjectDetail}
                onSelectProject={(id) =>
                  navigateTo({
                    selectedProjectId: id,
                    mobileProjectDetail: true,
                  })
                }
                onCloseMobileDetail={() =>
                  popOrNavigateTo({ ...nav, mobileProjectDetail: false })
                }
                onCreateProject={gtd.createProject}
                onUpdateProject={gtd.updateProject}
                onDeleteProject={gtd.deleteProject}
                onAddProjectVoiceNote={gtd.addProjectVoiceNote}
                onDeleteProjectVoiceNote={gtd.deleteProjectVoiceNote}
                onAddNextAction={handleAddNextAction}
                onToggleNextActionComplete={handleToggleNextActionComplete}
                onSaveLessonToReference={(title, tag, content, driveLinks) =>
                  gtd.addReferenceNote(title, tag, content, undefined, driveLinks)
                }
                onShareProjectWin={() => setShareKind('weekly-review')}
              />
            )}

            {nav.activeTab === 'more' && (
              <MoreView
                section={nav.moreSection}
                ownerUid={activeOwner.uid}
                onSelectSection={(section) =>
                  navigateTo({ activeTab: 'more', moreSection: section })
                }
                onBackToHub={() =>
                  popOrNavigateTo({
                    ...nav,
                    activeTab: 'more',
                    moreSection: 'hub',
                  })
                }
                store={store}
                onAddWaitingFor={gtd.addWaitingFor}
                onToggleWaitingComplete={gtd.toggleWaitingForComplete}
                onFollowUpWaiting={gtd.recordWaitingFollowUp}
                onDeleteWaiting={gtd.deleteWaitingFor}
                onAddSomeday={gtd.addSomedayItem}
                onPromoteSomeday={handlePromoteSomeday}
                onDeleteSomeday={gtd.deleteSomedayItem}
                onAddTickler={handleAddTickler}
                onDeleteTickler={handleDeleteTickler}
                google={google}
                onAddReference={gtd.addReferenceNote}
                onUpdateReference={gtd.updateReferenceNote}
                onAddReferenceVoiceNote={gtd.addReferenceVoiceNote}
                onDeleteReferenceVoiceNote={gtd.deleteReferenceVoiceNote}
                onDeleteReference={gtd.deleteReferenceNote}
                onAddChecklist={gtd.addChecklist}
                onToggleChecklistItem={gtd.toggleChecklistItem}
                onResetChecklist={gtd.resetChecklist}
                onDeleteChecklist={gtd.deleteChecklist}
                onAddHorizonArea={gtd.addHorizonArea}
                onDeleteHorizonArea={gtd.deleteHorizonArea}
                onAddHorizonGoal={gtd.addHorizonGoal}
                onDeleteHorizonGoal={gtd.deleteHorizonGoal}
                onUpdateHorizonsText={gtd.updateHorizonsText}
                onToggleReviewStep={gtd.toggleWeeklyReviewStep}
                onUpdateReviewNote={gtd.updateWeeklyReviewNote}
                onFinishReview={handleFinishWeeklyReview}
                endowedReviewStepIds={endowedReviewStepIds}
                onBlockWeeklyReview={() => google.blockWeeklyReviewOnCalendar(30, 7)}
                userEmail={activeOwner.email}
                syncStatus={syncStatus}
                onSignOut={() => void handleSignOut()}
                isGuest={Boolean(activeOwner.isGuest)}
                onSignInFromGuest={() => void handleGoogleSignIn()}
                onShareApp={() => setShareKind('app')}
                onShareWeeklyReview={() => setShareKind('weekly-review')}
                frequentPlaces={frequentPlaces}
                onSaveFrequentPlaces={handleSaveFrequentPlaces}
                reminderSchedule={reminderSchedule}
                onSaveReminderSchedule={handleSaveReminderSchedule}
                lockEnabled={Boolean(lockConfig?.enabled)}
                lockHint={lockConfig?.hint}
                onEnableLock={handleEnableLock}
                onChangeLock={handleChangeLock}
                onDisableLock={handleDisableLock}
                onLockNow={handleLockNow}
                onImport={gtd.importStoreData}
                onResetFresh={gtd.resetToFreshEmpty}
                onResetSample={gtd.resetToSampleData}
                onJump={handleJump}
              />
            )}
          </div>
        </main>
      </div>

      <MobileBottomNav
        activeTab={nav.activeTab}
        onSelectTab={handleSelectTab}
        inboxCount={store.inbox.length}
        missingActionProjectsCount={missingActionProjectsCount}
      />

      <FloatingCaptureButton
        onClick={() => {
          setCaptureInitialText('');
          navigateTo({ captureOpen: true }, { voiceMode: false });
        }}
        onVoiceClick={() => {
          setCaptureInitialText('');
          navigateTo({ captureOpen: true }, { voiceMode: true });
        }}
      />

      <QuickCaptureModal
        open={nav.captureOpen}
        ownerUid={activeOwner.uid}
        initialVoiceMode={captureVoiceMode}
        initialText={captureInitialText}
        frequentPlaces={frequentPlaces}
        onClose={() => {
          setCaptureInitialText('');
          popOrNavigateTo({ ...nav, captureOpen: false });
        }}
        onCapture={gtd.addToInbox}
      />

      <ProcessWizard
        open={nav.processOpen}
        inbox={store.inbox}
        projects={store.projects}
        frequentPlaces={frequentPlaces}
        clarifiedThisWeek={momentum.clarifiedThisWeek}
        onClose={() => popOrNavigateTo({ ...nav, processOpen: false })}
        onTrash={handleProcessTrash}
        onSomeday={handleProcessSomeday}
        onTickler={handleProcessTickler}
        onReference={handleProcessReference}
        onDoNowTwoMin={handleProcessTwoMin}
        onDelegate={handleProcessDelegate}
        onDeferCalendar={handleProcessDeferCalendar}
        onDeferNextAction={handleProcessDeferNextAction}
        onCreateProject={gtd.createProject}
        onBlockWeeklyReview={() => google.blockWeeklyReviewOnCalendar(30, 7)}
        onOpenTickler={() => {
          popOrNavigateTo({ ...nav, processOpen: false });
          handleJump('more', 'tickler');
        }}
        googleCalendarConnected={
          google.connected && google.config.calendarEnabled
        }
      />

      <CommandSearchOverlay
        open={searchOpen}
        store={store}
        frequentPlaces={frequentPlaces}
        onClose={() => setSearchOpen(false)}
        onNavigate={(tab, moreSection, projectId) => {
          setSearchOpen(false);
          if (tab === 'projects' && projectId) {
            navigateTo({
              activeTab: 'projects',
              selectedProjectId: projectId,
              mobileProjectDetail: true,
              captureOpen: false,
              processOpen: false,
              mindSweepOpen: false,
            });
            return;
          }
          handleJump(tab, moreSection);
        }}
        onQuickCapture={(prefillText) => {
          setSearchOpen(false);
          setCaptureInitialText(prefillText || '');
          navigateTo({ captureOpen: true }, { voiceMode: false });
        }}
      />

      <ShareModal
        open={shareKind !== null}
        kind={shareKind ?? 'app'}
        stats={shareStats}
        onClose={() => setShareKind(null)}
      />

      {guestGooglePrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-google-dialog-title"
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/80 backdrop-blur-sm p-0 md:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuestGooglePrompt(null);
          }}
        >
          <div className="w-full md:max-w-md rounded-t-3xl md:rounded-2xl bg-[#0D0D0D] border-t md:border border-[#262626] p-5 sm:p-6 space-y-4 shadow-2xl">
            <div>
              <h2
                id="guest-google-dialog-title"
                className="text-base font-semibold text-[#F5F5F5]"
              >
                Sign in to Connect {guestGooglePrompt}
              </h2>
              <p className="text-xs text-[#A3A3A3] mt-1.5 leading-relaxed">
                You are currently exploring ClearMind GTD in local Live Demo Mode. Sign in with your verified Google account to link {guestGooglePrompt} and enable Cloud Firestore sync (your Demo items remain saved on this device).
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setGuestGooglePrompt(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] transition-colors"
              >
                Continue Exploring Demo
              </button>
              <button
                type="button"
                onClick={() => {
                  setGuestGooglePrompt(null);
                  void handleGoogleSignIn();
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#38BDF8] text-[#000000] text-xs font-semibold hover:bg-[#56CCF9] transition-colors"
              >
                Sign in with Google
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
