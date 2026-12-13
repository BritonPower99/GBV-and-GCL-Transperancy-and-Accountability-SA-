import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopNav, type AppView } from './components/TopNav';
import { FeedView } from './components/FeedView';
import { ReelsView } from './components/ReelsView';
import { MetricsDashboardView } from './components/MetricsDashboardView';
import { ChatView } from './components/ChatView';
import { AnonymousReportView } from './components/AnonymousReportView';
import { ProfileView } from './components/ProfileView';
import { useCivicHub } from './hooks/useCivicHub';

const THEME_STORAGE_KEY = 'gbv_gcl_theme_v1';

function CivicAppShell() {
  const { profile } = useAuth();
  const hub = useCivicHub(profile.displayName);

  const [activeView, setActiveView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view') as AppView | null;
    if (v && ['feed', 'reels', 'metrics', 'chat', 'report', 'profile'].includes(v)) {
      return v;
    }
    return 'feed';
  });

  const [selectedReelId, setSelectedReelId] = useState<string | null>(null);
  const [lookupTrackingCode, setLookupTrackingCode] = useState<string | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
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

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-16 md:pb-0">
      <TopNav
        activeView={activeView}
        onNavigate={(view) => {
          if (view !== 'report') setLookupTrackingCode(null);
          setActiveView(view);
        }}
      />

      {hub.error && (
        <div
          role="alert"
          className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4"
        >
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
        {activeView === 'feed' && (
          <FeedView
            posts={hub.posts}
            metrics={hub.metrics}
            profile={profile}
            loading={hub.loading}
            onCreatePost={hub.createPost}
            onReact={hub.reactToPost}
            onShare={hub.sharePost}
            onAddComment={hub.addComment}
            onNavigate={setActiveView}
            onOpenReels={handleOpenReels}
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
          />
        )}

        {activeView === 'metrics' && (
          <MetricsDashboardView
            reports={hub.reports}
            globalMetrics={hub.metrics}
            wsConnected={hub.wsConnected}
            onUpdateStatus={hub.updateReportStatus}
            onInspectCode={handleLookupCode}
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
          />
        )}

        {activeView === 'report' && (
          <AnonymousReportView
            initialLookupCode={lookupTrackingCode}
            onSubmitReport={hub.submitAnonymousReport}
          />
        )}

        {activeView === 'profile' && (
          <ProfileView
            isDark={isDark}
            onToggleTheme={() => setIsDark((d) => !d)}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-5 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <p>GBV &amp; GCL Transparency and Accountability · South Africa Public Oversight Platform</p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveView('report')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Anonymous Intake
            </button>
            <button
              type="button"
              onClick={() => setActiveView('metrics')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Accountability Ledger
            </button>
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="hover:text-slate-900 dark:hover:text-white"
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
