import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Code2,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Globe,
  KeyRound,
  Layers,
  Lock,
  RefreshCw,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Unlink,
} from 'lucide-react';
import type {
  AdaptiveNlpStageResult,
  CanonicalSocialPost,
  InstagramContainerJobRecord,
  McpToolDescriptor,
  MetaAuthArchitectureId,
  MetaAuthArchitectureSpec,
  NormalizedSocialProfile,
  PlatformRateQuotaSpec,
  SocialOAuthStatusSummary,
  SocialProviderId,
  TokenLifecycleJobStatus,
  UnifiedPublishingJob,
} from '../types/social';
import { useAuth } from '../contexts/AuthContext';

type HubTab = 'auth' | 'feed' | 'nlp' | 'governance';
type EmbedModality = 'dom_injection' | 'sandboxed_iframe';

interface SocialOverviewPayload {
  metaArchitectures: MetaAuthArchitectureSpec[];
  oauthProviders: SocialOAuthStatusSummary[];
  tokenAutomationJobs: TokenLifecycleJobStatus[];
  igContainerHistory: InstagramContainerJobRecord[];
  feedSummary: {
    totalPosts: number;
    cacheHit: boolean;
    cachedAt: string;
    cacheBackend: 'redis' | 'memory_buffer';
  };
  profiles: NormalizedSocialProfile[];
  governance: {
    quotas: PlatformRateQuotaSpec[];
    http429Logs: Array<{
      id: string;
      provider: string;
      endpoint: string;
      retryAfterSec: number;
      fallbackAction: string;
      occurredAt: string;
    }>;
    weeklyAuditLastRunAt: string;
    changelogNotes: Array<{ provider: string; policy: string; verifiedDate: string }>;
  };
  publishingJobs: UnifiedPublishingJob[];
  mcpTools: McpToolDescriptor[];
  referencePdfPath: string;
}

const SAMPLE_SLANG_TEXT =
  'Eish Mzansi! Urgent community report from Gauteng & Western Cape: clinic procurement irregular tender notice shared under PRECCA & Domestic Violence Act protection check https://powerdevintegrations.org/case #EndGBV #StopCorruption @SA_CivicWatch @PublicProtectorZA';

const SAMPLE_CLEAN_TEXT =
  'Verified official oversight release: Auditor-General and SIU published quarterly transparency metrics for municipal water contracts in Pretoria under PFMA and POPIA guidelines. #PublicAccountability #TransparencySA @AGSA_SouthAfrica';

export function SocialApisHubView() {
  const { idToken, isOrgAdmin, refreshIdToken } = useAuth();
  const [activeTab, setActiveTab] = useState<HubTab>('auth');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<SocialOverviewPayload | null>(null);
  const [posts, setPosts] = useState<CanonicalSocialPost[]>([]);
  const [feedMeta, setFeedMeta] = useState<{
    cacheHit: boolean;
    cachedAt: string;
    cacheBackend: string;
  } | null>(null);

  // Category 1 state
  const [selectedMetaPath, setSelectedMetaPath] =
    useState<MetaAuthArchitectureId>('unified_system_user');
  const [preparedAuthLink, setPreparedAuthLink] = useState<{
    provider: SocialProviderId;
    url: string;
    configured: boolean;
  } | null>(null);

  // 3-Step IG Container Simulator / Execution state
  const [igMediaKind, setIgMediaKind] = useState<'IMAGE' | 'REELS' | 'CAROUSEL'>('REELS');
  const [igMediaUrl, setIgMediaUrl] = useState(
    'https://cdn.powerdevintegrations.org/public/gbv-support-briefing.mp4'
  );
  const [igCaption, setIgCaption] = useState(
    'Know your rights under the Domestic Violence Act & 24/7 support pathways across South Africa. #EndGBV #TransparencySA'
  );
  const [igBusy, setIgBusy] = useState(false);
  const [latestIgJob, setLatestIgJob] = useState<InstagramContainerJobRecord | null>(null);

  // Category 3 Feed & Web Embed state
  const [feedProviderFilter, setFeedProviderFilter] = useState<string>('all');
  const [feedSearch, setFeedSearch] = useState('');
  const [embedModality, setEmbedModality] = useState<EmbedModality>('dom_injection');
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Category 2 4-Stage Adaptive NLP Workbench state
  const [nlpInputText, setNlpInputText] = useState(SAMPLE_SLANG_TEXT);
  const [nlpPlatform, setNlpPlatform] = useState<CanonicalSocialPost['provider']>('tiktok');
  const [nlpFallback429, setNlpFallback429] = useState(false);
  const [nlpBusy, setNlpBusy] = useState(false);
  const [nlpResult, setNlpResult] = useState<AdaptiveNlpStageResult | null>(null);

  // Category 3 & 4 Unified Publishing & MCP state
  const [clientRequestId, setClientRequestId] = useState(
    () => `req-${Math.random().toString(36).slice(2, 10)}`
  );
  const [pubTargets, setPubTargets] = useState<
    Array<'powerdev_feed' | 'instagram' | 'facebook' | 'tiktok' | 'x' | 'linkedin'>
  >(['powerdev_feed', 'x']);
  const [pubCaption, setPubCaption] = useState(
    'Weekly public oversight ledger updated: verified accountability findings & survivor support resources published. #TransparencySA #EndGBV'
  );
  const [pubPrivacy, setPubPrivacy] = useState<
    'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'SELF_ONLY'
  >('PUBLIC_TO_EVERYONE');
  const [pubBusy, setPubBusy] = useState(false);
  const [selectedMcpTool, setSelectedMcpTool] = useState('fetch_normalized_posts');
  const [mcpOutput, setMcpOutput] = useState<string | null>(null);
  const [mcpBusy, setMcpBusy] = useState(false);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = idToken || (await refreshIdToken());
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [idToken, refreshIdToken]);

  const loadHubData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (feedProviderFilter !== 'all') params.set('provider', feedProviderFilter);
      if (feedSearch.trim()) params.set('search', feedSearch.trim());

      const [ovRes, feedRes] = await Promise.all([
        fetch('/api/v1/social/overview'),
        fetch(`/api/v1/social/feed?${params.toString()}`),
      ]);
      const ovJson = await ovRes.json();
      const feedJson = await feedRes.json();
      if (!ovRes.ok) throw new Error(ovJson.error || 'Failed to load social hub.');
      if (!feedRes.ok) throw new Error(feedJson.error || 'Failed to load social feed.');

      const payload = ovJson.overview as SocialOverviewPayload;
      setOverview(payload);
      if (!latestIgJob && payload.igContainerHistory.length > 0) {
        setLatestIgJob(payload.igContainerHistory[0]);
      }
      setPosts((feedJson.posts || []) as CanonicalSocialPost[]);
      setFeedMeta({
        cacheHit: Boolean(feedJson.cacheHit),
        cachedAt: String(feedJson.cachedAt || ''),
        cacheBackend: String(feedJson.cacheBackend || 'memory_buffer'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load social API gateway.');
    } finally {
      setLoading(false);
    }
  }, [feedProviderFilter, feedSearch, latestIgJob]);

  useEffect(() => {
    void loadHubData();
  }, [loadHubData]);

  // Listen for OAuth completion messages from callback window
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        provider?: string;
        handle?: string;
        error?: string;
      };
      if (data?.type === 'OAUTH_MEDIA_SUCCESS' || data?.type === 'OAUTH_AUTH_SUCCESS') {
        setNotice(
          `Connected ${String(data.provider || 'OAuth').toUpperCase()} (${data.handle || 'authorised'}).`
        );
        setPreparedAuthLink(null);
        void loadHubData();
      } else if (data?.type === 'OAUTH_MEDIA_ERROR' || data?.type === 'OAUTH_AUTH_ERROR') {
        setError(data.error || 'OAuth authorization failed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadHubData]);

  const handlePrepareOAuth = async (provider: SocialProviderId) => {
    setError(null);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const query = provider === 'meta' ? `?metaAuthPath=${selectedMetaPath}` : '';
      const resp = await fetch(`/api/v1/oauth/${provider}/url${query}`, {
        headers,
        credentials: 'include',
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Organization Admin sign-in is required to initiate OAuth.');
      }
      setPreparedAuthLink({
        provider,
        url: json.url,
        configured: Boolean(json.configured),
      });
      if (!json.configured) {
        setNotice(
          `${provider.toUpperCase()} client secrets are not set in Settings -> Secrets yet. Register ${json.callbackUrl} and add credentials before launching consent.`
        );
      } else {
        setNotice(
          `Signed browser-bound CSRF state cookie issued for ${provider.toUpperCase()}. Click "Open ${provider.toUpperCase()} Consent" below to authorise.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to prepare OAuth URL.');
    }
  };

  const handleDisconnectOAuth = async (provider: SocialProviderId) => {
    setError(null);
    try {
      const headers = await authHeaders();
      const resp = await fetch(`/api/v1/oauth/${provider}/disconnect`, {
        method: 'POST',
        headers,
        credentials: 'include',
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Disconnect failed.');
      setNotice(`Disconnected ${provider.toUpperCase()} OAuth token.`);
      void loadHubData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disconnect OAuth provider.');
    }
  };

  const handleRunIgContainerFlow = async (e: React.FormEvent) => {
    e.preventDefault();
    setIgBusy(true);
    setError(null);
    setNotice(null);
    try {
      const resp = await fetch('/api/v1/social/instagram/containers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaKind: igMediaKind,
          mediaUrl: igMediaUrl,
          caption: igCaption,
          carouselChildUrls:
            igMediaKind === 'CAROUSEL'
              ? [igMediaUrl, 'https://cdn.powerdevintegrations.org/public/legal-slide-2.png']
              : undefined,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Instagram container validation failed.');
      setLatestIgJob(json.job as InstagramContainerJobRecord);
      setNotice(
        json.job.mode === 'live_api'
          ? `Published IG container ${json.job.containerId} -> media ${json.job.publishedMediaId}.`
          : '3-Step Instagram Container Lifecycle preflight validated (connect Meta OAuth for live publishing).'
      );
      void loadHubData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Instagram container check failed.');
    } finally {
      setIgBusy(false);
    }
  };

  const handleRunNlpPipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    setNlpBusy(true);
    setError(null);
    setNotice(null);
    try {
      const resp = await fetch('/api/v1/social/ingest/normalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: nlpInputText,
          platform: nlpPlatform,
          rateLimitFallbackUsed: nlpFallback429,
          authorHandle: '@civic_field_watch',
          authorDisplayName: 'Civic Field Observer',
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'NLP normalization failed.');
      setNlpResult(json.result as AdaptiveNlpStageResult);
      setNotice(
        `Normalized via ${json.result.stage2Preprocessing.selectedModelPath} and pushed to cached social feed.`
      );
      void loadHubData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute 4-stage NLP pipeline.');
    } finally {
      setNlpBusy(false);
    }
  };

  const handleSubmitUnifiedJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setPubBusy(true);
    setError(null);
    setNotice(null);
    try {
      const resp = await fetch('/api/v1/social/publishing/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientRequestId,
          platforms: pubTargets,
          caption: pubCaption,
          privacyLevel: pubPrivacy,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Publishing job failed.');
      setNotice(
        json.deduplicated
          ? `Idempotency hit: returned existing job for clientRequestId "${clientRequestId}".`
          : `Queued Unified Publishing Job ${json.job.id} (${json.job.status}).`
      );
      void loadHubData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit publishing job.');
    } finally {
      setPubBusy(false);
    }
  };

  const handleExecuteMcpTool = async () => {
    setMcpBusy(true);
    setError(null);
    try {
      const args: Record<string, unknown> =
        selectedMcpTool === 'normalize_post_nlp4'
          ? { rawText: nlpInputText, platform: nlpPlatform }
          : selectedMcpTool === 'export_social_archive'
            ? { format: 'json' }
            : selectedMcpTool === 'queue_unified_publish_job'
              ? { clientRequestId: `mcp-${Date.now()}`, caption: pubCaption, platforms: ['powerdev_feed'] }
              : {};
      const resp = await fetch(`/api/v1/social/mcp/tools/${selectedMcpTool}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'MCP execution failed.');
      setMcpOutput(JSON.stringify(json, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MCP execution failed.');
    } finally {
      setMcpBusy(false);
    }
  };

  const embedOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://app.example.com';
  const embedIframeSrc = `/embed/social-feed?provider=${encodeURIComponent(feedProviderFilter)}`;
  const activeEmbedSnippet = useMemo(() => {
    if (embedModality === 'sandboxed_iframe') {
      return `<iframe\n  src="${embedOrigin}${embedIframeSrc}"\n  title="POWERDEV Normalized Social Feed"\n  sandbox="allow-popups allow-popups-to-escape-sandbox"\n  loading="lazy"\n  style="width:100%;height:460px;border:1px solid rgba(212,175,55,0.25);border-radius:12px;">\n</iframe>`;
    }
    return `<div id="powerdev-social-feed" data-provider="${feedProviderFilter}"></div>\n<script>\n  fetch('${embedOrigin}/api/v1/social/feed?provider=${feedProviderFilter}')\n    .then(r => r.json())\n    .then(({ posts }) => console.log('SEO DOM posts ready:', posts.length));\n</script>`;
  }, [embedModality, embedOrigin, embedIframeSrc, feedProviderFilter]);

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(activeEmbedSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-[#D4AF37]">
              <Globe className="w-4 h-4" aria-hidden="true" />
              <span>Enterprise API-First Architecture (AFEA) · Web Integration</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-[#F4F1EA] mt-1">
              Social Media APIs &amp; Web Integration Hub
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 mt-1 max-w-3xl">
              Server-authenticated Meta Graph v25.0 (3-Step IG Container &amp; Unified Business Login),
              TikTok Display &amp; Content Posting v2, X PKCE, LinkedIn OAuth, Adaptive 4-Stage NLP/NER,
              DOM/iFrame Embeds, Rate Governance, and MCP Agent Server.
            </p>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
            <a
              href="/assets/aistudio/Social_Media_APIs___Web_Integration__Categorized_Source_Compilation_fc3399cb.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap border border-stone-200 dark:border-white/15 text-stone-700 dark:text-stone-200 hover:border-[#D4AF37]/60 transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              <span>Reference Guide PDF</span>
              <ExternalLink className="w-3 h-3 opacity-70" aria-hidden="true" />
            </a>
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap border border-stone-200 dark:border-white/15 text-stone-700 dark:text-stone-200 hover:border-emerald-500/60 transition-colors"
            >
              <FileCode2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              <span>OpenAPI 3.1.0</span>
            </a>
            <button
              type="button"
              onClick={() => void loadHubData()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap bg-amber-600 hover:bg-amber-500 dark:bg-[#D4AF37] dark:hover:bg-[#E5C158] text-white dark:text-[#090A0D] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh Gateway</span>
            </button>
          </div>
        </div>

        {/* Sub-tab Navigation */}
        <div
          role="tablist"
          aria-label="Social Media APIs Hub sections"
          className="mt-5 pt-4 border-t border-stone-200 dark:border-white/10 flex flex-wrap gap-2"
        >
          {(
            [
              { id: 'auth', label: 'Platform Auth & Lifecycle', icon: KeyRound },
              { id: 'feed', label: 'Normalized Feed & Embeds', icon: Layers },
              { id: 'nlp', label: '4-Stage NLP Pipeline', icon: Cpu },
              { id: 'governance', label: 'Publishing, Governance & MCP', icon: Activity },
            ] as Array<{ id: HubTab; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-stone-900 text-[#F4F1EA] dark:bg-[#D4AF37] dark:text-[#090A0D]'
                    : 'bg-stone-100 dark:bg-white/[0.04] text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-white/[0.08]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-rose-300 dark:border-rose-700/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: Category 1 — Official Platform Auth, 3 Meta Paths, 3-Step IG Container & Lifecycle */}
      {activeTab === 'auth' && overview && (
        <div className="space-y-6">
          {/* OAuth Provider Cards */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {overview.oauthProviders.map((prov) => (
              <div
                key={prov.provider}
                className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-stone-900 dark:text-[#F4F1EA]">
                        {prov.label}
                      </h2>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 bg-stone-100 dark:bg-white/[0.06] text-stone-600 dark:text-stone-300">
                        {prov.authProtocol}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-stone-500 dark:text-stone-400 mt-1 break-all">
                      Callback: {prov.callbackUrl}
                    </p>
                  </div>

                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded whitespace-nowrap shrink-0 ${
                      prov.connected
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : prov.configured
                          ? 'bg-amber-500/15 text-amber-700 dark:text-[#D4AF37]'
                          : 'bg-stone-200 dark:bg-white/10 text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {prov.connected
                      ? 'Connected'
                      : prov.configured
                        ? 'Secrets Configured'
                        : 'Awaiting Secrets'}
                  </span>
                </div>

                {prov.accountHandle && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                    Active Account: <span className="font-mono">{prov.accountHandle}</span>
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200 dark:border-white/10">
                  <span className="text-[11px] text-stone-500 dark:text-stone-400">
                    Health: <strong className="text-stone-800 dark:text-stone-200">{prov.tokenHealth}</strong>
                  </span>

                  <div className="flex items-center gap-2">
                    {isOrgAdmin ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handlePrepareOAuth(prov.provider)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 dark:bg-[#D4AF37] dark:hover:bg-[#E5C158] text-white dark:text-[#090A0D] cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{prov.connected ? 'Reconnect OAuth' : 'Prepare OAuth'}</span>
                        </button>
                        {prov.connected && (
                          <button
                            type="button"
                            onClick={() => void handleDisconnectOAuth(prov.provider)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 cursor-pointer"
                          >
                            <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Disconnect</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 dark:text-stone-400">
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        <span>Org Admin required to authorize</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </section>

          {preparedAuthLink && (
            <div className="rounded-xl border border-amber-400/50 dark:border-[#D4AF37]/50 bg-amber-50/70 dark:bg-[#D4AF37]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-stone-800 dark:text-[#F4F1EA]">
                <p className="font-bold">
                  CSRF State Cookie &amp; {preparedAuthLink.provider.toUpperCase()} Authorization URL Ready
                </p>
                <p className="font-mono text-[11px] opacity-80 break-all mt-0.5">
                  {preparedAuthLink.url}
                </p>
              </div>
              <a
                href={preparedAuthLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-600 dark:bg-[#10B981] text-white dark:text-[#090A0D] shrink-0"
              >
                <span>Open {preparedAuthLink.provider.toUpperCase()} Consent</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          )}

          {/* Meta 3 Authentication Architectures (Post-Basic Display Sunset) */}
          <section className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">
                Meta &amp; Instagram Authentication Architectures (Post-Basic Display Sunset)
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                Select the Meta Business or Creator integration path matching your Graph API scopes.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {overview.metaArchitectures.map((arch) => {
                const selected = selectedMetaPath === arch.id;
                return (
                  <button
                    key={arch.id}
                    type="button"
                    onClick={() => setSelectedMetaPath(arch.id)}
                    className={`text-left rounded-xl p-4 border transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-500 dark:border-[#D4AF37] bg-amber-50/70 dark:bg-[#D4AF37]/10'
                        : 'border-stone-200 dark:border-white/10 hover:border-stone-400 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-stone-900 dark:text-[#F4F1EA]">
                        {arch.integrationPath}
                      </span>
                      {arch.recommended && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                          Recommended
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-amber-700 dark:text-[#D4AF37] mt-1">
                      Host: {arch.apiHost} · FB Page: {arch.fbPageRequired ? 'Yes' : 'No'}
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-300 mt-2">
                      {arch.capabilities}
                    </p>
                    <p className="text-[11px] font-mono text-stone-500 dark:text-stone-400 mt-2">
                      {arch.tokenFamily}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3-Step Instagram Container Publishing Flow + Lifecycle Jobs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">
                  3-Step Instagram Container Publishing Lifecycle
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                  Validates public HTTPS constraints, Reels auto-mapping, or 2-10 carousel items before firing Steps 1-3.
                </p>
              </div>

              <form onSubmit={handleRunIgContainerFlow} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="ig-media-kind"
                      className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1"
                    >
                      Container Type
                    </label>
                    <select
                      id="ig-media-kind"
                      value={igMediaKind}
                      onChange={(e) =>
                        setIgMediaKind(e.target.value as 'IMAGE' | 'REELS' | 'CAROUSEL')
                      }
                      className="w-full px-3 py-2 rounded-lg text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                    >
                      <option value="REELS">Single Video (Publishes as Reels)</option>
                      <option value="IMAGE">Single Public HTTPS Image</option>
                      <option value="CAROUSEL">Mixed Carousel (2-10 Child Containers)</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="ig-media-url"
                      className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1"
                    >
                      Public HTTPS Media URL
                    </label>
                    <input
                      id="ig-media-url"
                      type="url"
                      required
                      value={igMediaUrl}
                      onChange={(e) => setIgMediaUrl(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ig-caption"
                    className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1"
                  >
                    Caption
                  </label>
                  <textarea
                    id="ig-caption"
                    rows={2}
                    required
                    value={igCaption}
                    onChange={(e) => setIgCaption(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                  />
                </div>

                <button
                  type="submit"
                  disabled={igBusy}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-600 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{igBusy ? 'Running 3-Step Flow...' : 'Run Container Lifecycle'}</span>
                </button>
              </form>

              {latestIgJob && (
                <div className="pt-3 border-t border-stone-200 dark:border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-stone-800 dark:text-[#F4F1EA]">
                      Execution Trace ({latestIgJob.mode === 'live_api' ? 'Live Graph API' : 'Preflight Validated'})
                    </span>
                    <span className="font-mono text-[11px] text-amber-700 dark:text-[#D4AF37]">
                      status_code: {latestIgJob.containerStatusCode}
                    </span>
                  </div>
                  {latestIgJob.steps.map((step) => (
                    <div
                      key={step.stepNumber}
                      className="p-2.5 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>
                          Step {step.stepNumber}: {step.name}
                        </span>
                        <span
                          className={
                            step.status === 'completed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-stone-500 dark:text-stone-400'
                          }
                        >
                          {step.status}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 break-all">
                        {step.endpoint}
                      </p>
                      <p className="text-[11px] text-stone-600 dark:text-stone-300 mt-1">
                        {step.detail}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Token & Asset Lifecycle Automation */}
            <section className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">
                  Token &amp; CDN Cover Lifecycle Automation
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                  Background schedules keeping TikTok tokens refreshed (12h), Meta tokens renewed (60d),
                  and static CDN cover URLs re-hydrated (6h).
                </p>
              </div>
              <div className="space-y-3">
                {overview.tokenAutomationJobs.map((job) => (
                  <div
                    key={job.id}
                    className="p-3.5 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-stone-900 dark:text-[#F4F1EA]">
                        {job.label}
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                        {job.cadence}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-300">{job.detail}</p>
                    <div className="text-[11px] font-mono text-stone-500 dark:text-stone-400 flex flex-wrap gap-4">
                      <span>Last run: {new Date(job.lastRunAt).toLocaleTimeString()}</span>
                      <span>Next run: {new Date(job.nextRunAt).toLocaleTimeString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: Category 3 — Normalized Gateway Feed & DOM vs iFrame Embedding Modalities */}
      {activeTab === 'feed' && (
        <div className="space-y-6">
          {/* Web Embedding Modalities Switcher & Live Preview */}
          <section className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">
                  Browser Embedding Modalities: Native SEO DOM Injection vs. Sandboxed iFrame
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                  Compare organic search indexability + custom styling (Curator.io model) against cross-origin sandbox isolation (Walls.io / EmbedSocial model).
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setEmbedModality('dom_injection')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    embedModality === 'dom_injection'
                      ? 'bg-amber-600 dark:bg-[#D4AF37] text-white dark:text-[#090A0D]'
                      : 'bg-stone-100 dark:bg-white/[0.05] text-stone-700 dark:text-stone-300'
                  }`}
                >
                  Native SEO DOM Injection
                </button>
                <button
                  type="button"
                  onClick={() => setEmbedModality('sandboxed_iframe')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    embedModality === 'sandboxed_iframe'
                      ? 'bg-amber-600 dark:bg-[#D4AF37] text-white dark:text-[#090A0D]'
                      : 'bg-stone-100 dark:bg-white/[0.05] text-stone-700 dark:text-stone-300'
                  }`}
                >
                  Cross-Origin Sandboxed iFrame
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                    <Code2 className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                    <span>Integration Snippet</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopySnippet()}
                    className="text-xs font-semibold text-amber-700 dark:text-[#D4AF37] hover:underline cursor-pointer"
                  >
                    {copiedSnippet ? 'Copied!' : 'Copy Snippet'}
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-stone-950 text-stone-100 text-[11px] font-mono overflow-x-auto border border-white/10">
                  {activeEmbedSnippet}
                </pre>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  {embedModality === 'dom_injection'
                    ? 'Trade-off: Crawlers index full feed copy for SEO and inherit page styles; requires scoped CSS isolation.'
                    : 'Trade-off: Zero third-party style or script collisions; search engines do not index framed DOM text.'}
                </p>
              </div>

              <div className="lg:col-span-7">
                {embedModality === 'sandboxed_iframe' ? (
                  <div className="rounded-lg border border-stone-200 dark:border-[#D4AF37]/30 overflow-hidden bg-[#0B0D12]">
                    <div className="px-3 py-1.5 text-[11px] font-mono bg-stone-900 text-stone-300 border-b border-white/10 flex items-center justify-between">
                      <span>Live Sandboxed iFrame Preview ({embedIframeSrc})</span>
                      <a
                        href={embedIframeSrc}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#D4AF37] hover:underline"
                      >
                        Open Raw Embed
                      </a>
                    </div>
                    <iframe
                      title="POWERDEV Normalized Social Feed Sandboxed Embed"
                      src={embedIframeSrc}
                      sandbox="allow-popups allow-popups-to-escape-sandbox"
                      className="w-full h-80 border-0"
                    />
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-stone-800 dark:text-[#F4F1EA]">
                        Native DOM Render · {posts.length} Canonical Posts
                      </span>
                      {feedMeta && (
                        <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                          Gateway Cache: {feedMeta.cacheBackend} ({feedMeta.cacheHit ? 'HIT' : 'FRESH'})
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor="feed-provider-filter" className="sr-only">
                        Filter feed by social platform
                      </label>
                      <select
                        id="feed-provider-filter"
                        value={feedProviderFilter}
                        onChange={(e) => setFeedProviderFilter(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                      >
                        <option value="all">All Platforms</option>
                        <option value="instagram">Instagram</option>
                        <option value="tiktok">TikTok</option>
                        <option value="x">X (Twitter)</option>
                        <option value="linkedin">LinkedIn</option>
                        <option value="powerdev">POWERDEV Internal</option>
                      </select>

                      <label htmlFor="feed-search-input" className="sr-only">
                        Search normalized social posts
                      </label>
                      <input
                        id="feed-search-input"
                        type="search"
                        placeholder="Filter by keyword, handle, entity..."
                        value={feedSearch}
                        onChange={(e) => setFeedSearch(e.target.value)}
                        className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 max-h-96 overflow-y-auto pr-1">
                      {posts.map((post) => (
                        <article
                          key={post.id}
                          className="p-3.5 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-bold text-stone-900 dark:text-[#F4F1EA]">
                                {post.authorDisplayName}
                              </span>
                              <span className="font-mono text-stone-500 dark:text-stone-400">
                                {post.authorHandle}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] font-mono">
                              <span className="uppercase text-amber-700 dark:text-[#D4AF37] font-bold">
                                {post.provider}
                              </span>
                              <span className="text-stone-500 dark:text-stone-400">
                                {post.sentiment}
                              </span>
                            </div>
                          </div>

                          <p className="text-xs text-stone-700 dark:text-stone-200 leading-relaxed">
                            {post.bodyClean}
                          </p>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400 pt-1">
                            <span className="font-mono">
                              NLP: {post.nlpRoute} · {post.hashtags.join(' ') || '#TransparencySA'}
                            </span>
                            <span>
                              {post.likesCount} likes · {post.sharesCount} shares
                            </span>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Category 2 — Adaptive 4-Stage NLP/NER Normalizer Workbench */}
      {activeTab === 'nlp' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">
                Adaptive 4-Stage Feed Processing Workbench
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                Tests async collection buffering, regex filtering, slang-detection routing (RoBERTa vs standard NLP), NER decomposition, and canonical JSON output.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setNlpInputText(SAMPLE_SLANG_TEXT);
                  setNlpPlatform('tiktok');
                }}
                className="px-2.5 py-1 rounded text-[11px] font-semibold bg-amber-100 dark:bg-[#D4AF37]/15 text-amber-900 dark:text-[#E5C158] cursor-pointer"
              >
                Load Slang / RoBERTa Sample
              </button>
              <button
                type="button"
                onClick={() => {
                  setNlpInputText(SAMPLE_CLEAN_TEXT);
                  setNlpPlatform('linkedin');
                }}
                className="px-2.5 py-1 rounded text-[11px] font-semibold bg-stone-100 dark:bg-white/[0.06] text-stone-700 dark:text-stone-200 cursor-pointer"
              >
                Load Institutional Clean Sample
              </button>
            </div>

            <form onSubmit={handleRunNlpPipeline} className="space-y-3">
              <div>
                <label
                  htmlFor="nlp-platform"
                  className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1"
                >
                  Source Social Network
                </label>
                <select
                  id="nlp-platform"
                  value={nlpPlatform}
                  onChange={(e) =>
                    setNlpPlatform(e.target.value as CanonicalSocialPost['provider'])
                  }
                  className="w-full px-3 py-2 rounded-lg text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                >
                  <option value="tiktok">TikTok</option>
                  <option value="instagram">Instagram</option>
                  <option value="x">X (Twitter)</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="facebook">Facebook</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="nlp-raw-text"
                  className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1"
                >
                  Raw Unstructured Social Payload
                </label>
                <textarea
                  id="nlp-raw-text"
                  rows={5}
                  required
                  value={nlpInputText}
                  onChange={(e) => setNlpInputText(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={nlpFallback429}
                  onChange={(e) => setNlpFallback429(e.target.checked)}
                />
                <span>Simulate HTTP 429 rate-limit adaptive intake fallback</span>
              </label>

              <button
                type="submit"
                disabled={nlpBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-600 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer disabled:opacity-50"
              >
                <Cpu className="w-4 h-4" aria-hidden="true" />
                <span>{nlpBusy ? 'Processing 4 Stages...' : 'Execute 4-Stage NLP Normalizer'}</span>
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
            <h2 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">
              Stage 1–4 Pipeline Telemetry &amp; Canonical Schema Output
            </h2>

            {!nlpResult ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Submit a raw post on the left to inspect regex stripping, the slang detection gate decision,
                domain NER extraction, and the normalized canonical JSON payload.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10">
                    <div className="font-bold text-amber-700 dark:text-[#D4AF37]">
                      Stage 1 · Collection &amp; Buffer
                    </div>
                    <p className="font-mono text-[11px] mt-1">
                      Queue: {nlpResult.stage1Collection.bufferedQueueId} ({nlpResult.stage1Collection.latencyMs}ms)
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      HTTP 429 Fallback:{' '}
                      {nlpResult.stage1Collection.rateLimitFallbackUsed ? 'Active' : 'Nominal API Stream'}
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10">
                    <div className="font-bold text-emerald-600 dark:text-emerald-400">
                      Stage 2 · Slang Gate Decision
                    </div>
                    <p className="text-xs font-semibold mt-1">
                      Route: {nlpResult.stage2Preprocessing.selectedModelPath}
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      Slang tokens:{' '}
                      {nlpResult.stage2Preprocessing.slangTokensFound.join(', ') || 'None detected'}
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 text-xs space-y-1.5">
                  <div className="font-bold text-stone-900 dark:text-[#F4F1EA]">
                    Stage 3 · NER &amp; Marker Decomposition
                  </div>
                  <p>
                    <strong>Hashtags:</strong>{' '}
                    <span className="font-mono">
                      {nlpResult.stage3Extraction.hashtags.join(', ') || 'None'}
                    </span>
                  </p>
                  <p>
                    <strong>Mentions:</strong>{' '}
                    <span className="font-mono">
                      {nlpResult.stage3Extraction.mentions.join(', ') || 'None'}
                    </span>
                  </p>
                  <p>
                    <strong>Domain Entities:</strong>{' '}
                    {nlpResult.stage3Extraction.entities.length > 0
                      ? nlpResult.stage3Extraction.entities
                          .map((e) => `${e.text} (${e.category})`)
                          .join(' · ')
                      : 'No statutory/civic entities matched'}
                  </p>
                </div>

                <div>
                  <div className="text-xs font-bold text-stone-800 dark:text-[#F4F1EA] mb-1">
                    Stage 4 · Canonical Social Post Schema (JSON)
                  </div>
                  <pre className="p-3 rounded-lg bg-stone-950 text-emerald-200 text-[11px] font-mono overflow-x-auto max-h-64 border border-white/10">
                    {JSON.stringify(nlpResult.stage4CanonicalPost, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: Category 3 & 4 — Unified Async Publishing, Rate Quotas, Open Export & MCP */}
      {activeTab === 'governance' && overview && (
        <div className="space-y-6">
          {/* Rate Quotas & Open Export */}
          <section className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">
                  Platform Rate Limits, Throttling Governance &amp; Vendor Lock-In Export
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                  Enforced platform ceilings, HTTP 429 incident logs, and monthly open-format CSV/JSON archive exports.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href="/api/v1/social/export?format=csv"
                  download
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-stone-200 dark:border-white/15 hover:border-[#D4AF37]"
                >
                  <Download className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span>Export Open CSV</span>
                </a>
                <a
                  href="/api/v1/social/export?format=json"
                  download
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-stone-200 dark:border-white/15 hover:border-emerald-500"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  <span>Export Open JSON</span>
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {overview.governance.quotas.map((q) => {
                const pct = Math.min(
                  100,
                  Math.round((q.usedInWindow / Math.max(1, q.maxRequestsInWindow)) * 100)
                );
                return (
                  <div
                    key={q.provider}
                    className="p-3.5 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-stone-900 dark:text-[#F4F1EA]">
                        {q.label}
                      </span>
                      <span className="text-[11px] font-mono whitespace-nowrap shrink-0 text-amber-700 dark:text-[#D4AF37]">
                        429s: {q.http429Count}
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      {q.enforcedLimitLabel}
                    </p>
                    <div className="h-1.5 rounded-full bg-stone-200 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-amber-600 dark:bg-[#D4AF37]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-mono text-stone-500 dark:text-stone-400">
                      <span>Used: {q.usedInWindow}/{q.maxRequestsInWindow}</span>
                      <span>
                        Posts: {q.dailyPostsUsed}/{q.dailyPostsMax ?? '∞'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Unified Async Publishing w/ clientRequestId Idempotency */}
            <section className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">
                  Unified Asynchronous Publishing (Idempotent Jobs)
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                  Multi-platform dispatch protected by <code className="font-mono">clientRequestId</code> idempotency and rate-quota preflight.
                </p>
              </div>

              <form onSubmit={handleSubmitUnifiedJob} className="space-y-3">
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label
                      htmlFor="pub-client-req-id"
                      className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1"
                    >
                      Idempotency Key (clientRequestId)
                    </label>
                    <input
                      id="pub-client-req-id"
                      type="text"
                      required
                      value={clientRequestId}
                      onChange={(e) => setClientRequestId(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg text-xs font-mono bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setClientRequestId(`req-${Math.random().toString(36).slice(2, 10)}`)
                    }
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-stone-200 dark:border-white/15 cursor-pointer"
                  >
                    New Key
                  </button>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Target Destinations
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(
                      ['powerdev_feed', 'instagram', 'facebook', 'tiktok', 'x', 'linkedin'] as const
                    ).map((target) => {
                      const checked = pubTargets.includes(target);
                      return (
                        <label
                          key={target}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border cursor-pointer ${
                            checked
                              ? 'border-amber-500 dark:border-[#D4AF37] bg-amber-50 dark:bg-[#D4AF37]/10'
                              : 'border-stone-200 dark:border-white/10'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setPubTargets((prev) =>
                                prev.includes(target)
                                  ? prev.filter((p) => p !== target)
                                  : [...prev, target]
                              )
                            }
                          />
                          <span className="font-mono">{target}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="pub-tiktok-privacy"
                    className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1"
                  >
                    TikTok Creator-Info Privacy Preflight
                  </label>
                  <select
                    id="pub-tiktok-privacy"
                    value={pubPrivacy}
                    onChange={(e) =>
                      setPubPrivacy(
                        e.target.value as
                          | 'PUBLIC_TO_EVERYONE'
                          | 'MUTUAL_FOLLOW_FRIENDS'
                          | 'SELF_ONLY'
                      )
                    }
                    className="w-full px-3 py-1.5 rounded-lg text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                  >
                    <option value="PUBLIC_TO_EVERYONE">PUBLIC_TO_EVERYONE</option>
                    <option value="MUTUAL_FOLLOW_FRIENDS">MUTUAL_FOLLOW_FRIENDS</option>
                    <option value="SELF_ONLY">SELF_ONLY</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pub-caption-text"
                    className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1"
                  >
                    Cross-Platform Dispatch Caption
                  </label>
                  <textarea
                    id="pub-caption-text"
                    rows={3}
                    required
                    value={pubCaption}
                    onChange={(e) => setPubCaption(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                  />
                </div>

                <button
                  type="submit"
                  disabled={pubBusy}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-600 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer disabled:opacity-50"
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{pubBusy ? 'Queueing Job...' : 'Submit Unified Publishing Job'}</span>
                </button>
              </form>

              {overview.publishingJobs.length > 0 && (
                <div className="pt-3 border-t border-stone-200 dark:border-white/10 space-y-2 max-h-56 overflow-y-auto">
                  {overview.publishingJobs.slice(0, 5).map((job) => (
                    <div
                      key={job.id}
                      className="p-2.5 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold">{job.clientRequestId}</span>
                        <span className="text-[11px] font-semibold text-amber-700 dark:text-[#D4AF37]">
                          {job.status}
                        </span>
                      </div>
                      {job.perPlatformResults.map((r) => (
                        <p key={r.platform} className="text-[11px] text-stone-600 dark:text-stone-300">
                          <strong className="font-mono">{r.platform}:</strong> {r.message}
                        </p>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* MCP Server AI Agent Tool Explorer */}
            <section className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA] flex items-center gap-2">
                  <Bot className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                  <span>MCP Server &amp; AI Agent Integration Surface</span>
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                  Exposes normalized feeds, 4-stage NLP normalization, rate audits, and publishing jobs via <code className="font-mono">/api/v1/social/mcp/manifest</code>.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <label htmlFor="mcp-tool-select" className="sr-only">
                  Select MCP server tool
                </label>
                <select
                  id="mcp-tool-select"
                  value={selectedMcpTool}
                  onChange={(e) => setSelectedMcpTool(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg text-xs font-mono bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15"
                >
                  {overview.mcpTools.map((tool) => (
                    <option key={tool.name} value={tool.name}>
                      {tool.name} ({tool.category})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleExecuteMcpTool()}
                  disabled={mcpBusy}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 bg-amber-600 hover:bg-amber-500 dark:bg-[#D4AF37] text-white dark:text-[#090A0D] cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{mcpBusy ? 'Invoking...' : 'Invoke MCP Tool'}</span>
                </button>
              </div>

              {mcpOutput ? (
                <pre className="p-3 rounded-lg bg-stone-950 text-emerald-200 text-[11px] font-mono overflow-x-auto max-h-64 border border-white/10">
                  {mcpOutput}
                </pre>
              ) : (
                <div className="space-y-2">
                  {overview.governance.changelogNotes.map((c) => (
                    <div
                      key={c.provider}
                      className="p-2.5 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold text-stone-900 dark:text-[#F4F1EA]">
                        <span>{c.provider}</span>
                        <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                          <span>{c.verifiedDate}</span>
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-600 dark:text-stone-300 mt-0.5">
                        {c.policy}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
