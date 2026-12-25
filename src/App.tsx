import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopNav, type AppView } from './components/TopNav';
import { WorkspaceRail } from './components/WorkspaceRail';
import { HomeView } from './components/HomeView';
import { FeedView } from './components/FeedView';
import { ReelsView } from './components/ReelsView';
import { MetricsDashboardView } from './components/MetricsDashboardView';
import { EvidenceCentreView } from './components/EvidenceCentreView';
import { AssistantView } from './components/AssistantView';
import { ChatView } from './components/ChatView';
import { AnonymousReportView } from './components/AnonymousReportView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { ProfileView } from './components/ProfileView';
import { MediaPipelineView } from './components/MediaPipelineView';
import { SocialApisHubView } from './components/SocialApisHubView';
import { WorkspaceView } from './components/WorkspaceView';
import { ScamShieldView, type ScamIntakePrefillDraft } from './components/ScamShieldView';
import { useCivicHub } from './hooks/useCivicHub';

const THEME_STORAGE_KEY = 'gbv_gcl_theme_v2';

const VALID_VIEWS: AppView[] = [
  'home',
  'feed',
  'reels',
  'media',
  'social_apis',
  'workspace',
  'metrics',
  'evidence',
  'assistant',
  'scam_shield',
  'chat',
  'report',
  'admin',
  'profile',
];

function CivicAppShell() {
  const { profile, idToken, isOrgAdmin, toggleSavedPost, setInterests } = useAuth();
  const hub = useCivicHub(profile.displayName, isOrgAdmin, idToken);

  const [activeView, setActiveView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view') as AppView | null;
    if (v && VALID_VIEWS.includes(v)) {
      return v;
    }
    return 'home';
  });

  const [savedOnlyFilter, setSavedOnlyFilter] = useState(false);
  const [selectedReelId, setSelectedReelId] = useState<string | null>(null);
  const [lookupTrackingCode, setLookupTrackingCode] = useState<string | null>(null);
  const [scamPrefillDraft, setScamPrefillDraft] = useState<ScamIntakePrefillDraft | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      return stored ? stored === 'dark' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeView]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [isDark]);

  const handleOpenReels = (postId: string) => {
    setSelectedReelId(postId);
    setActiveView('reels');
  };

  const handleLookupCode = (code: string) => {
    setLookupTrackingCode(code);
    setActiveView('report');
  };

  const handleToggleInterest = (topic: string) => {
    const exists = profile.interests.includes(topic);
    const next = exists
      ? profile.interests.filter((i) => i !== topic)
      : [...profile.interests, topic];
    void setInterests(next);
  };

  const handleNavigate = (view: AppView) => {
    if (view !== 'report') {
      setLookupTrackingCode(null);
      setScamPrefillDraft(null);
    }
    if (view !== 'feed') setSavedOnlyFilter(false);
    setActiveView(view);
  };

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-[#090A0D] text-stone-900 dark:text-[#F4F1EA] pb-16 md:pb-0">
      <TopNav
        activeView={activeView}
        isOrgAdmin={isOrgAdmin}
        unreadAlertsCount={hub.unreadAlertsCount}
        onNavigate={handleNavigate}
      />

      {hub.error && (
        <div role="alert" className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4">
          <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg flex items-center justify-between gap-4 text-xs text-rose-800 dark:text-rose-200">
            <span>{hub.error}</span>
            <button
              type="button"
              onClick={hub.fetchInitialData}
              className="font-semibold underline shrink-0"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeView === 'home' ? (
          <HomeView
            posts={hub.posts}
            reports={hub.reports}
            metrics={hub.metrics}
            governance={hub.governance}
            profile={profile}
            onToggleInterest={handleToggleInterest}
            onNavigate={handleNavigate}
            onOpenReels={handleOpenReels}
            onInspectCode={handleLookupCode}
          />
        ) : (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex items-start gap-6">
            <WorkspaceRail
              activeView={activeView}
              isOrgAdmin={isOrgAdmin}
              unreadAlertsCount={hub.unreadAlertsCount}
              savedCount={profile.savedPostIds.length}
              isDark={isDark}
              onToggleTheme={() => setIsDark((d) => !d)}
              onNavigate={handleNavigate}
              onOpenSaved={() => {
                setSavedOnlyFilter(true);
                setActiveView('feed');
              }}
            />

            <div className="flex-1 min-w-0">
              {activeView === 'feed' && (
                <FeedView
                  posts={hub.posts}
                  metrics={hub.metrics}
                  profile={profile}
                  loading={hub.loading}
                  savedOnlyFilter={savedOnlyFilter}
                  onClearSavedFilter={() => setSavedOnlyFilter(false)}
                  onToggleSave={toggleSavedPost}
                  onFlagContent={hub.flagContent}
                  onCreatePost={hub.createPost}
                  onReact={hub.reactToPost}
                  onShare={hub.sharePost}
                  onAddComment={hub.addComment}
                  onNavigate={handleNavigate}
                  onOpenReels={handleOpenReels}
                  onInspectCode={handleLookupCode}
                />
              )}

              {activeView === 'reels' && (
                <ReelsView
                  posts={hub.posts}
                  initialReelId={selectedReelId}
                  profile={profile}
                  onReact={hub.reactToPost}
                  onShare={hub.sharePost}
                  onCreatePost={hub.createPost}
                  onRunResearch={hub.runResearch}
                />
              )}

              {activeView === 'media' && <MediaPipelineView />}

              {activeView === 'social_apis' && <SocialApisHubView />}

              {activeView === 'workspace' && <WorkspaceView metrics={hub.metrics} />}

              {activeView === 'metrics' && (
                <MetricsDashboardView
                  reports={hub.reports}
                  globalMetrics={hub.metrics}
                  wsConnected={hub.wsConnected}
                  onUpdateStatus={hub.updateReportStatus}
                  onInspectCode={handleLookupCode}
                />
              )}

              {activeView === 'evidence' && (
                <EvidenceCentreView
                  evidence={hub.evidence}
                  governance={hub.governance}
                  onInspectCode={handleLookupCode}
                />
              )}

              {activeView === 'assistant' && (
                <AssistantView
                  onAskAssistant={hub.askAssistant}
                  onNavigate={handleNavigate}
                />
              )}

              {activeView === 'scam_shield' && (
                <ScamShieldView
                  onEscalateToZeroKnowledgeIntake={(draft) => {
                    setScamPrefillDraft(draft);
                    setLookupTrackingCode(null);
                    setActiveView('report');
                  }}
                />
              )}

              {activeView === 'chat' && (
                <ChatView
                  activeChannel={hub.activeChannel}
                  messagesByChannel={hub.chatByChannel}
                  presence={hub.presence}
                  wsConnected={hub.wsConnected}
                  profile={profile}
                  onSwitchChannel={hub.switchChannel}
                  onSendMessage={hub.sendChatMessage}
                  onReactMessage={hub.reactToChatMessage}
                  onLookupTrackingCode={handleLookupCode}
                  onInspectInScamShield={() => handleNavigate('scam_shield')}
                />
              )}

              {activeView === 'report' && (
                <AnonymousReportView
                  initialLookupCode={lookupTrackingCode}
                  initialDraft={scamPrefillDraft}
                  governance={hub.governance}
                  onSubmitReport={hub.submitAnonymousReport}
                />
              )}

              {activeView === 'admin' && (
                <AdminDashboardView
                  reports={hub.reports}
                  governance={hub.governance}
                  unreadAlertsCount={hub.unreadAlertsCount}
                  onFetchOverview={hub.fetchAdminOverview}
                  onUpdateReport={hub.adminUpdateReport}
                  onPublishEvidence={hub.adminPublishEvidence}
                  onModerateFlag={hub.adminModerateFlag}
                  onApproveRole={hub.adminApproveRole}
                  onRevokeRole={hub.adminRevokeRole}
                  onUpdateGovernance={hub.adminUpdateGovernance}
                  onToggleWorkflow={hub.adminToggleWorkflow}
                  onMarkAlertsRead={hub.markAllAlertsRead}
                />
              )}

              {activeView === 'profile' && (
                <ProfileView isDark={isDark} onToggleTheme={() => setIsDark((d) => !d)} />
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-stone-200 dark:border-white/10 bg-white dark:bg-[#0B0D12] py-6 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-stone-500 dark:text-stone-400">
          <div className="text-center md:text-left space-y-1">
            <p className="font-semibold text-stone-800 dark:text-[#F4F1EA]">
              GBV &amp; GCL Transparency and Accountability · South Africa Public Oversight Platform
            </p>
            <p>
              Software product of <span className="text-amber-700 dark:text-[#D4AF37] font-semibold">PowerDevIntegrations</span> (EST. since 1999) ·{' '}
              <span className="font-mono">powerdevintegrations@gmail.com</span> · Admin Desk:{' '}
              <span className="font-mono">0790856376</span> · Reporting Line:{' '}
              <span className="font-mono">0663777844</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => handleNavigate('media')} className="hover:text-[#D4AF37] cursor-pointer">
              Media Hub
            </button>
            <button type="button" onClick={() => handleNavigate('social_apis')} className="hover:text-[#D4AF37] cursor-pointer">
              Social APIs Hub
            </button>
            <button type="button" onClick={() => handleNavigate('scam_shield')} className="hover:text-[#D4AF37] cursor-pointer">
              Scam Shield
            </button>
            <button type="button" onClick={() => handleNavigate('workspace')} className="hover:text-[#D4AF37] cursor-pointer">
              Google Workspace
            </button>
            <button type="button" onClick={() => handleNavigate('report')} className="hover:text-[#D4AF37] cursor-pointer">
              Anonymous Intake
            </button>
            <button type="button" onClick={() => handleNavigate('evidence')} className="hover:text-[#D4AF37] cursor-pointer">
              Evidence Centre
            </button>
            <button type="button" onClick={() => handleNavigate('admin')} className="hover:text-[#D4AF37] cursor-pointer">
              Org Admin Desk
            </button>
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="hover:text-[#D4AF37] cursor-pointer"
            >
              {isDark ? 'Light Theme' : 'Dark Theme'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <CivicAppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
