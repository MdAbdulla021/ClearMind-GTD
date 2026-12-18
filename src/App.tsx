import { useEffect, useMemo, useState } from 'react';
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
import { ALLOWED_EMAIL, auth, googleProvider } from './firebase';
import { useGtdStore, type CloudOwner } from './store/useGtdStore';
import type { MoreSectionId, TabId } from './types/gtd';
import { isAllowedOwnerUser } from './utils/firestoreSync';
import { getProjectsMissingNextAction } from './utils/gtdLogic';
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

      if (
        !isAllowedOwnerUser(user.email, user.emailVerified, ALLOWED_EMAIL)
      ) {
        await signOut(auth);
        setCloudOwner(null);
        setAuthError('Access restricted to owner.');
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      setCloudOwner({
        uid: user.uid,
        email: user.email || ALLOWED_EMAIL,
      });
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  const gtd = useGtdStore(cloudOwner);
  const { store, syncStatus } = gtd;

  const [lockConfig, setLockConfig] = useState<LockConfig | null>(() =>
    loadLockConfig()
  );
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    const cfg = loadLockConfig();
    if (!cfg?.enabled) return true;
    return isSessionUnlocked();
  });

  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [moreSection, setMoreSection] = useState<MoreSectionId>('hub');
  const [captureOpen, setCaptureOpen] = useState(false);
  const [processOpen, setProcessOpen] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  const isLocked = Boolean(lockConfig?.enabled && !unlocked);

  const missingActionProjectsCount = useMemo(
    () =>
      getProjectsMissingNextAction(store.projects, store.nextActions).length,
    [store.projects, store.nextActions]
  );

  const openWaitingCount = useMemo(
    () => store.waitingFor.filter((w) => !w.completed).length,
    [store.waitingFor]
  );

  // Desktop keyboard shortcuts: N = Quick Capture, P = Process Inbox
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
      if (captureOpen || processOpen) return;

      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setCaptureOpen(true);
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        setProcessOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cloudOwner, captureOpen, processOpen, isLocked]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      if (
        !isAllowedOwnerUser(user.email, user.emailVerified, ALLOWED_EMAIL)
      ) {
        await signOut(auth);
        setAuthError('Access restricted to owner.');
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

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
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
    setCaptureOpen(false);
    setProcessOpen(false);
    await signOut(auth);
    setCloudOwner(null);
  };

  const handleUnlockAttempt = async (passphrase: string): Promise<boolean> => {
    if (!lockConfig?.hash) {
      setUnlocked(true);
      return true;
    }
    const ok = await verifyPassphrase(passphrase, lockConfig.hash);
    if (ok) {
      setSessionUnlocked(true);
      setUnlocked(true);
    }
    return ok;
  };

  const handleEnableLock = async (passphrase: string, hint?: string) => {
    const hash = await sha256Hex(passphrase);
    const nextConfig: LockConfig = {
      enabled: true,
      hash,
      hint,
      updatedAt: new Date().toISOString(),
    };
    saveLockConfig(nextConfig);
    setLockConfig(nextConfig);
    setSessionUnlocked(true);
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
    if (!lockConfig?.hash) {
      clearLockConfig();
      setLockConfig(null);
      setUnlocked(true);
      return { ok: true };
    }
    const valid = await verifyPassphrase(currentPassphrase, lockConfig.hash);
    if (!valid) {
      return { ok: false, error: 'Current PIN or passphrase is incorrect.' };
    }
    clearLockConfig();
    setLockConfig(null);
    setUnlocked(true);
    return { ok: true };
  };

  const handleLockNow = () => {
    if (!lockConfig?.enabled) return;
    setCaptureOpen(false);
    setProcessOpen(false);
    setSessionUnlocked(false);
    setUnlocked(false);
  };

  const handleSelectTab = (tab: TabId) => {
    setActiveTab(tab);
    if (tab === 'more' && moreSection === undefined) {
      setMoreSection('hub');
    }
  };

  const handlePromoteSomeday = (somedayId: string) => {
    const newId = gtd.promoteSomedayToProject(somedayId);
    if (newId) {
      setSelectedProjectId(newId);
      setActiveTab('projects');
    }
  };

  const handleJump = (tab: TabId, nextMoreSection?: MoreSectionId) => {
    if (tab === 'more' && nextMoreSection) {
      setMoreSection(nextMoreSection);
    }
    setActiveTab(tab);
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
          <p className="text-xs text-[#A3A3A3]">Verifying private session...</p>
        </div>
      </div>
    );
  }

  if (!cloudOwner) {
    return (
      <AuthGateScreen
        onSignIn={handleGoogleSignIn}
        errorMessage={authError}
        allowedEmailHint={ALLOWED_EMAIL}
      />
    );
  }

  if (isLocked) {
    return <LockScreen hint={lockConfig?.hint} onUnlock={handleUnlockAttempt} />;
  }

  return (
    <div className="min-h-screen bg-[#000000] text-[#F5F5F5]">
      <DesktopSidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenCapture={() => setCaptureOpen(true)}
        onOpenProcess={() => setProcessOpen(true)}
        onSelectMoreSection={setMoreSection}
        inboxCount={store.inbox.length}
        missingActionProjectsCount={missingActionProjectsCount}
        waitingCount={openWaitingCount}
        lockEnabled={Boolean(lockConfig?.enabled)}
        onLockNow={handleLockNow}
      />

      <div className="md:pl-64">
        <TopSyncBar
          syncStatus={syncStatus}
          userEmail={cloudOwner.email}
          lockEnabled={Boolean(lockConfig?.enabled)}
          onLockNow={handleLockNow}
          onSignOut={() => void handleSignOut()}
        />

        <main className="pb-28 md:pb-16">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
            {activeTab === 'today' && (
              <TodayView
                calendar={store.calendar}
                nextActions={store.nextActions}
                projects={store.projects}
                inbox={store.inbox}
                onToggleActionComplete={gtd.toggleNextActionComplete}
                onAddCalendarEvent={gtd.addCalendarEvent}
                onDeleteCalendarEvent={gtd.deleteCalendarEvent}
                onGoToInbox={() => setActiveTab('inbox')}
                onStartProcess={() => setProcessOpen(true)}
              />
            )}

            {activeTab === 'inbox' && (
              <InboxView
                inbox={store.inbox}
                onAddToInbox={gtd.addToInbox}
                onAddManyToInbox={gtd.addManyToInbox}
                onDeleteInboxItem={gtd.deleteInboxItem}
                onStartProcess={() => setProcessOpen(true)}
              />
            )}

            {activeTab === 'next' && (
              <NextActionsView
                nextActions={store.nextActions}
                projects={store.projects}
                onToggleComplete={gtd.toggleNextActionComplete}
                onDeleteAction={gtd.deleteNextAction}
                onAddAction={gtd.addNextAction}
              />
            )}

            {activeTab === 'projects' && (
              <ProjectsView
                projects={store.projects}
                nextActions={store.nextActions}
                areas={store.horizons.areas20k}
                initialSelectedProjectId={selectedProjectId}
                onCreateProject={gtd.createProject}
                onUpdateProject={gtd.updateProject}
                onDeleteProject={gtd.deleteProject}
                onAddNextAction={gtd.addNextAction}
                onToggleNextActionComplete={gtd.toggleNextActionComplete}
              />
            )}

            {activeTab === 'more' && (
              <MoreView
                section={moreSection}
                onSelectSection={setMoreSection}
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
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        inboxCount={store.inbox.length}
        missingActionProjectsCount={missingActionProjectsCount}
      />

      <FloatingCaptureButton onClick={() => setCaptureOpen(true)} />

      <QuickCaptureModal
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        onCapture={gtd.addToInbox}
      />

      <ProcessWizard
        open={processOpen}
        inbox={store.inbox}
        projects={store.projects}
        onClose={() => setProcessOpen(false)}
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
