import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { AuthGateScreen } from './components/AuthGateScreen';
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
import { TodayView } from './components/TodayView';
import { TopSyncBar } from './components/TopSyncBar';
import { auth, googleProvider } from './firebase';
import { useGtdStore, type CloudOwner } from './store/useGtdStore';
import type { MoreSectionId, TabId } from './types/gtd';
import { isAllowedOwnerUser } from './utils/firestoreSync';
import { getProjectsMissingNextAction } from './utils/gtdLogic';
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

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [cloudOwner, setCloudOwner] = useState<CloudOwner | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      if (err instanceof Error && err.message) {
        setAuthError(err.message);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setCloudOwner(null);
        setAuthReady(true);
        return;
      }

      const email = (
        user.email ||
        user.providerData?.[0]?.email ||
        ''
      ).trim();

      if (!isAllowedOwnerUser(email, user.emailVerified)) {
        await signOut(auth);
        setCloudOwner(null);
        setAuthError('Please verify your Google account email to sign in.');
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      setCloudOwner({
        uid: user.uid,
        email,
      });
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  const gtd = useGtdStore(cloudOwner);
  const { store, syncStatus, syncError, retrySync } = gtd;

  const [lockConfig, setLockConfig] = useState<LockConfig | null>(null);
  const [unlocked, setUnlocked] = useState<boolean>(true);

  useEffect(() => {
    if (!cloudOwner) {
      setLockConfig(null);
      setUnlocked(true);
      return;
    }
    const cfg = loadLockConfig(cloudOwner.uid);
    setLockConfig(cfg);
    setUnlocked(cfg?.enabled ? isSessionUnlocked(cloudOwner.uid) : true);
  }, [cloudOwner]);

  const [nav, setNav] = useState<AppNavSnapshot>(INITIAL_NAV_SNAPSHOT);
  const [captureVoiceMode, setCaptureVoiceMode] = useState(false);
  const navStackRef = useRef<AppNavSnapshot[]>([INITIAL_NAV_SNAPSHOT]);
  const navIndexRef = useRef<number>(0);
  const navRef = useRef<AppNavSnapshot>(nav);
  navRef.current = nav;

  const isLocked = Boolean(lockConfig?.enabled && !unlocked);
  const workspaceActive = Boolean(cloudOwner && !isLocked);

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
  }, [workspaceActive, cloudOwner?.uid]);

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

  // Desktop keyboard shortcuts: N = Quick Capture, V = Voice Capture, P = Process Inbox
  useEffect(() => {
    if (!cloudOwner || isLocked) return;
    const handleKeyDown = (e: KeyboardEvent) => {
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
      if (nav.captureOpen || nav.processOpen || nav.mindSweepOpen) return;

      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        navigateTo({ captureOpen: true }, { voiceMode: false });
      } else if (e.key === 'v' || e.key === 'V') {
        e.preventDefault();
        navigateTo({ captureOpen: true }, { voiceMode: true });
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        navigateTo({ processOpen: true });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    cloudOwner,
    isLocked,
    nav.captureOpen,
    nav.processOpen,
    nav.mindSweepOpen,
    navigateTo,
  ]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      if (!isAllowedOwnerUser(user.email, user.emailVerified)) {
        await signOut(auth);
        setAuthError('Please verify your Google account email to sign in.');
      }
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      const isMobile =
        typeof window !== 'undefined' &&
        (window.innerWidth < 768 ||
          /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

      if (
        isMobile &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }

      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        return;
      }

      if (code === 'auth/unauthorized-domain') {
        const host =
          typeof window !== 'undefined' ? window.location.hostname : '';
        if (host === '127.0.0.1') {
          const localhostUrl = window.location.href.replace(
            '://127.0.0.1',
            '://localhost'
          );
          setAuthError(
            `127.0.0.1 is not an authorized Firebase domain. Open ${localhostUrl} instead, or add 127.0.0.1 in Firebase Console → Authentication → Settings → Authorized domains.`
          );
        } else {
          setAuthError(
            `Domain "${host || 'current host'}" is not authorized for Google Sign-In. Add it in Firebase Console → Authentication → Settings → Authorized domains.`
          );
        }
        return;
      }

      setAuthError(
        error instanceof Error
          ? error.message
          : 'Sign-in failed. Please try again.'
      );
    }
  };

  const handleSignOut = async () => {
    setCaptureVoiceMode(false);
    await signOut(auth);
    setCloudOwner(null);
  };

  const handleUnlockAttempt = async (passphrase: string): Promise<boolean> => {
    if (!lockConfig?.hash) {
      setUnlocked(true);
      return true;
    }
    const ok = await verifyPassphrase(passphrase, lockConfig.hash);
    if (ok && cloudOwner) {
      setSessionUnlocked(true, cloudOwner.uid);
      setUnlocked(true);
    }
    return ok;
  };

  const handleEnableLock = async (passphrase: string, hint?: string) => {
    if (!cloudOwner) return;
    const hash = await sha256Hex(passphrase);
    const nextConfig: LockConfig = {
      enabled: true,
      hash,
      hint,
      updatedAt: new Date().toISOString(),
    };
    saveLockConfig(nextConfig, cloudOwner.uid);
    setLockConfig(nextConfig);
    setSessionUnlocked(true, cloudOwner.uid);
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
    if (!cloudOwner) {
      return { ok: false, error: 'Not signed in.' };
    }
    if (!lockConfig?.hash) {
      clearLockConfig(cloudOwner.uid);
      setLockConfig(null);
      setUnlocked(true);
      return { ok: true };
    }
    const valid = await verifyPassphrase(currentPassphrase, lockConfig.hash);
    if (!valid) {
      return { ok: false, error: 'Current PIN or passphrase is incorrect.' };
    }
    clearLockConfig(cloudOwner.uid);
    setLockConfig(null);
    setUnlocked(true);
    return { ok: true };
  };

  const handleLockNow = () => {
    if (!lockConfig?.enabled || !cloudOwner) return;
    setSessionUnlocked(false, cloudOwner.uid);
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

  if (!cloudOwner) {
    return (
      <AuthGateScreen
        onSignIn={handleGoogleSignIn}
        errorMessage={authError}
      />
    );
  }

  if (isLocked) {
    return <LockScreen hint={lockConfig?.hint} onUnlock={handleUnlockAttempt} />;
  }

  return (
    <div className="min-h-screen bg-[#000000] text-[#F5F5F5]">
      <DesktopSidebar
        activeTab={nav.activeTab}
        onSelectTab={handleSelectTab}
        onOpenCapture={() => navigateTo({ captureOpen: true }, { voiceMode: false })}
        onOpenVoiceCapture={() =>
          navigateTo({ captureOpen: true }, { voiceMode: true })
        }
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
          userEmail={cloudOwner.email}
          lockEnabled={Boolean(lockConfig?.enabled)}
          onLockNow={handleLockNow}
          onSignOut={() => void handleSignOut()}
        />

        <main className="pb-28 md:pb-16">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
            {nav.activeTab === 'today' && (
              <TodayView
                calendar={store.calendar}
                nextActions={store.nextActions}
                projects={store.projects}
                inbox={store.inbox}
                onToggleActionComplete={gtd.toggleNextActionComplete}
                onAddCalendarEvent={gtd.addCalendarEvent}
                onDeleteCalendarEvent={gtd.deleteCalendarEvent}
                onGoToInbox={() => navigateTo({ activeTab: 'inbox' })}
                onStartProcess={() => navigateTo({ processOpen: true })}
              />
            )}

            {nav.activeTab === 'inbox' && (
              <InboxView
                inbox={store.inbox}
                ownerUid={cloudOwner.uid}
                mindSweepOpen={nav.mindSweepOpen}
                onOpenMindSweep={() => navigateTo({ mindSweepOpen: true })}
                onCloseMindSweep={() =>
                  popOrNavigateTo({ ...nav, mindSweepOpen: false })
                }
                onAddToInbox={gtd.addToInbox}
                onAddManyToInbox={gtd.addManyToInbox}
                onDeleteInboxItem={gtd.deleteInboxItem}
                onStartProcess={() => navigateTo({ processOpen: true })}
              />
            )}

            {nav.activeTab === 'next' && (
              <NextActionsView
                nextActions={store.nextActions}
                projects={store.projects}
                onToggleComplete={gtd.toggleNextActionComplete}
                onDeleteAction={gtd.deleteNextAction}
                onAddAction={gtd.addNextAction}
              />
            )}

            {nav.activeTab === 'projects' && (
              <ProjectsView
                projects={store.projects}
                nextActions={store.nextActions}
                areas={store.horizons.areas20k}
                ownerUid={cloudOwner.uid}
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
                onAddNextAction={gtd.addNextAction}
                onToggleNextActionComplete={gtd.toggleNextActionComplete}
              />
            )}

            {nav.activeTab === 'more' && (
              <MoreView
                section={nav.moreSection}
                ownerUid={cloudOwner.uid}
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
                onAddTickler={gtd.addTicklerItem}
                onDeleteTickler={gtd.deleteTicklerItem}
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
                onFinishReview={gtd.finishWeeklyReview}
                userEmail={cloudOwner.email}
                syncStatus={syncStatus}
                onSignOut={() => void handleSignOut()}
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
        onClick={() => navigateTo({ captureOpen: true }, { voiceMode: false })}
        onVoiceClick={() =>
          navigateTo({ captureOpen: true }, { voiceMode: true })
        }
      />

      <QuickCaptureModal
        open={nav.captureOpen}
        ownerUid={cloudOwner.uid}
        initialVoiceMode={captureVoiceMode}
        onClose={() => popOrNavigateTo({ ...nav, captureOpen: false })}
        onCapture={gtd.addToInbox}
      />

      <ProcessWizard
        open={nav.processOpen}
        inbox={store.inbox}
        projects={store.projects}
        onClose={() => popOrNavigateTo({ ...nav, processOpen: false })}
        onTrash={gtd.processInboxToTrash}
        onSomeday={gtd.processInboxToSomeday}
        onTickler={gtd.processInboxToTickler}
        onReference={gtd.processInboxToReference}
        onDoNowTwoMin={gtd.processInboxDoNowTwoMin}
        onDelegate={gtd.processInboxToWaitingFor}
        onDeferCalendar={gtd.processInboxToCalendar}
        onDeferNextAction={gtd.processInboxToNextAction}
        onCreateProject={gtd.createProject}
      />
    </div>
  );
}
