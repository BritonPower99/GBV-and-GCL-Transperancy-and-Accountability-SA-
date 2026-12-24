import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  KeyRound,
  Link2,
  Lock,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Unlink,
} from 'lucide-react';
import type {
  EditorialClassification,
  MediaAnalyticsSummary,
  MediaAssetFull,
  MediaChannelTarget,
  MediaIngestionJobRecord,
  MediaLifecycleStatus,
  MediaPublicationRecord,
  MediaSourceRecord,
  SourceCategory,
} from '../../types/media';
import {
  EDITORIAL_CLASSIFICATIONS,
  MEDIA_CHANNEL_LABELS,
  MEDIA_LIFECYCLE_STATUSES,
  SOURCE_CATEGORIES,
} from '../../types/media';
import { useAuth } from '../../contexts/AuthContext';

type SubDesk = 'editorial' | 'publishing' | 'sources' | 'observability';

interface OAuthProviderState {
  provider: 'meta' | 'tiktok';
  configured: boolean;
  callbackUrl: string;
  authUrl: string | null;
  connectors: Array<{
    id: string;
    provider: string;
    status: string;
    accountHandle: string | null;
    tokenHealth: string;
    tokenExpiresAt: string | null;
    grantedScopes: string[];
  }>;
}

function getClientChannelHint(mediaType: string, channel: MediaChannelTarget): string | null {
  if (channel === 'tiktok' && mediaType !== 'video') {
    return 'TikTok API v2 requires a validated MP4/WebM video asset.';
  }
  if (channel === 'instagram' && mediaType === 'audio') {
    return 'Instagram Graph API requires an image or video derivative (audio-only unsupported).';
  }
  if (channel === 'image_gallery' && mediaType !== 'image') {
    return 'Image gallery destinations only accept validated image assets.';
  }
  if (channel === 'audio_podcast' && mediaType !== 'audio') {
    return 'Audio & Podcast feeds require an audio asset.';
  }
  return null;
}

export function MediaPipelineAdminPanel() {
  const { idToken, refreshIdToken } = useAuth();

  const [desk, setDesk] = useState<SubDesk>('editorial');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [assets, setAssets] = useState<MediaAssetFull[]>([]);
  const [sources, setSources] = useState<MediaSourceRecord[]>([]);
  const [publications, setPublications] = useState<MediaPublicationRecord[]>([]);
  const [jobs, setJobs] = useState<MediaIngestionJobRecord[]>([]);
  const [analytics, setAnalytics] = useState<MediaAnalyticsSummary | null>(null);
  const [metaOAuth, setMetaOAuth] = useState<OAuthProviderState | null>(null);
  const [tiktokOAuth, setTiktokOAuth] = useState<OAuthProviderState | null>(null);
  const [openApiJson, setOpenApiJson] = useState<string | null>(null);

  // Editorial review selection
  const [selectedAssetId, setSelectedAssetId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [reviewDecision, setReviewDecision] = useState<MediaLifecycleStatus>('Approved');
  const [reviewClass, setReviewClass] = useState<EditorialClassification>(
    'Independently verified reporting'
  );
  const [reviewReason, setReviewReason] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');
  const [copyrightChecked, setCopyrightChecked] = useState(true);
  const [consentChecked, setConsentChecked] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Publishing composer state
  const [pubAssetId, setPubAssetId] = useState<string>('');
  const [pubChannel, setPubChannel] = useState<MediaChannelTarget>('news_feed');
  const [pubCaption, setPubCaption] = useState('');
  const [pubHashtags, setPubHashtags] = useState('#TransparencySA, #Accountability');
  const [pubLink, setPubLink] = useState('');
  const [pubScheduledFor, setPubScheduledFor] = useState('');

  // New RSS / API source form
  const [srcName, setSrcName] = useState('');
  const [srcProvider, setSrcProvider] = useState('');
  const [srcCategory, setSrcCategory] = useState<SourceCategory>('RSS & Atom Feed');
  const [srcWebsite, setSrcWebsite] = useState('');
  const [srcEndpoint, setSrcEndpoint] = useState('');
  const [srcAuthMethod, setSrcAuthMethod] = useState('Public Feed Attribution');
  const [srcAttribution, setSrcAttribution] = useState('');
  const [srcRateLimit, setSrcRateLimit] = useState(60);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = idToken || (await refreshIdToken());
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [idToken, refreshIdToken]);

  const loadAllPipelineData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await authHeaders();
      const [assetsRes, sourcesRes, pubsRes, jobsRes, analyticsRes, metaRes, tiktokRes] =
        await Promise.all([
          fetch('/api/v1/media?scope=admin', { headers }),
          fetch('/api/v1/media/sources', { headers }),
          fetch('/api/v1/media/publications', { headers }),
          fetch('/api/v1/media/jobs', { headers }),
          fetch('/api/v1/media/analytics', { headers }),
          fetch('/api/v1/oauth/meta/status', { headers }),
          fetch('/api/v1/oauth/tiktok/status', { headers }),
        ]);

      const [assetsJson, sourcesJson, pubsJson, jobsJson, analyticsJson, metaJson, tiktokJson] =
        await Promise.all([
          assetsRes.json(),
          sourcesRes.json(),
          pubsRes.json(),
          jobsRes.json(),
          analyticsRes.json(),
          metaRes.json(),
          tiktokRes.json(),
        ]);

      if (!assetsRes.ok) {
        throw new Error(assetsJson.error || 'Failed to load admin media catalog.');
      }

      const loadedAssets = (assetsJson.assets || []) as MediaAssetFull[];
      setAssets(loadedAssets);
      setSources((sourcesJson.sources || []) as MediaSourceRecord[]);
      setPublications((pubsJson.publications || []) as MediaPublicationRecord[]);
      setJobs((jobsJson.jobs || []) as MediaIngestionJobRecord[]);
      setAnalytics((analyticsJson.analytics || null) as MediaAnalyticsSummary | null);
      setMetaOAuth(metaJson as OAuthProviderState);
      setTiktokOAuth(tiktokJson as OAuthProviderState);

      if (!selectedAssetId && loadedAssets.length > 0) {
        const firstReview =
          loadedAssets.find((a) => a.publicationStatus === 'Awaiting review') || loadedAssets[0];
        setSelectedAssetId(firstReview.id);
        setReviewClass(firstReview.editorialClassification);
      }
      if (!pubAssetId && loadedAssets.length > 0) {
        const firstApproved =
          loadedAssets.find(
            (a) =>
              !a.isConfidentialEvidence &&
              (a.publicationStatus === 'Approved' || a.publicationStatus === 'Published')
          ) || loadedAssets[0];
        if (firstApproved) setPubAssetId(firstApproved.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load media pipeline controls.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders, pubAssetId, selectedAssetId]);

  useEffect(() => {
    void loadAllPipelineData();
  }, [loadAllPipelineData]);

  // Listen for OAuth completion messages from Meta/TikTok callback tabs
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data as { type?: string; provider?: string; handle?: string; error?: string };
      if (payload?.type === 'OAUTH_MEDIA_SUCCESS') {
        setNotice(
          `Connected ${payload.provider} account (${payload.handle || 'authorised'}). Refreshing connector registry.`
        );
        void loadAllPipelineData();
      } else if (payload?.type === 'OAUTH_MEDIA_ERROR') {
        setError(payload.error || 'External media OAuth authorization failed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadAllPipelineData]);

  const filteredAssets = useMemo(() => {
    if (statusFilter === 'ALL') return assets;
    return assets.filter((a) => a.publicationStatus === statusFilter);
  }, [assets, statusFilter]);

  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId) || filteredAssets[0] || null,
    [assets, filteredAssets, selectedAssetId]
  );

  const selectedPubAsset = useMemo(
    () => assets.find((a) => a.id === pubAssetId) || null,
    [assets, pubAssetId]
  );

  const publishableAssets = useMemo(
    () =>
      assets.filter(
        (a) =>
          !a.isConfidentialEvidence &&
          a.privacyClassification !== 'Confidential' &&
          (a.publicationStatus === 'Approved' || a.publicationStatus === 'Published')
      ),
    [assets]
  );

  const channelWarning = useMemo(() => {
    if (!selectedPubAsset) return null;
    return getClientChannelHint(selectedPubAsset.mediaType, pubChannel);
  }, [pubChannel, selectedPubAsset]);

  const handleSelectAsset = (asset: MediaAssetFull) => {
    setSelectedAssetId(asset.id);
    setReviewClass(asset.editorialClassification);
    setReviewDecision(asset.publicationStatus === 'Awaiting review' ? 'Approved' : asset.publicationStatus);
    setCopyrightChecked(Boolean(asset.attribution?.copyrightCleared ?? true));
    setConsentChecked(Boolean(asset.attribution?.consentConfirmed ?? true));
  };

  const handleSubmitEditorialReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset) return;
    setBusyAction('review');
    setError(null);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const resp = await fetch(`/api/v1/media/${encodeURIComponent(selectedAsset.id)}/review`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision: reviewDecision,
          editorialClassification: reviewClass,
          reason: reviewReason.trim(),
          verificationNotes: reviewNotes.trim() || reviewReason.trim(),
          copyrightChecked,
          consentChecked,
        }),
      });
      const data = (await resp.json()) as { error?: string; asset?: MediaAssetFull };
      if (!resp.ok) throw new Error(data.error || 'Editorial review submission failed.');
      setReviewReason('');
      setReviewNotes('');
      setNotice(
        `Editorial decision recorded for "${selectedAsset.title}": ${reviewDecision} (${reviewClass}).`
      );
      await loadAllPipelineData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply editorial review.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunAiAdvisory = async () => {
    if (!selectedAsset) return;
    setBusyAction('ai');
    setError(null);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const resp = await fetch(`/api/v1/media/${encodeURIComponent(selectedAsset.id)}/ai-analyze`, {
        method: 'POST',
        headers,
      });
      const data = (await resp.json()) as {
        error?: string;
        advisory?: { summary: string; suggestedTopics: string[] };
      };
      if (!resp.ok) throw new Error(data.error || 'AI advisory analysis unavailable.');
      setNotice(
        `Advisory Gemini summary generated (flagged as non-authoritative). Topics: ${(
          data.advisory?.suggestedTopics || []
        ).join(', ')}`
      );
      await loadAllPipelineData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI advisory request failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublishDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pubAssetId) return;
    setBusyAction('publish');
    setError(null);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const tags = pubHashtags
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const resp = await fetch(`/api/v1/media/${encodeURIComponent(pubAssetId)}/publish`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelTarget: pubChannel,
          caption: pubCaption.trim() || selectedPubAsset?.title || 'Verified civic update',
          hashtags: tags,
          attributionLink: pubLink.trim() || undefined,
          scheduledFor: pubScheduledFor ? new Date(pubScheduledFor).toISOString() : undefined,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        publication?: MediaPublicationRecord;
      };
      if (!resp.ok) {
        setError(data.error || 'Channel publication failed.');
        await loadAllPipelineData();
        return;
      }
      setPubCaption('');
      setNotice(
        `Dispatch queued for ${MEDIA_CHANNEL_LABELS[pubChannel]} (status: ${data.publication?.status || 'published'}).`
      );
      await loadAllPipelineData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publication dispatch error.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRetryPublication = async (pubId: string) => {
    setBusyAction(`pub-${pubId}`);
    setError(null);
    try {
      const headers = await authHeaders();
      const resp = await fetch(`/api/v1/media/publications/${encodeURIComponent(pubId)}/retry`, {
        method: 'POST',
        headers,
      });
      const data = (await resp.json()) as { ok?: boolean; publication?: MediaPublicationRecord; error?: string };
      if (!data.ok) {
        setError(data.publication?.errorMessage || data.error || 'Publication retry remained failed.');
      } else {
        setNotice(`Publication ${pubId} delivered successfully.`);
      }
      await loadAllPipelineData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncSource = async (sourceId: string) => {
    setBusyAction(`sync-${sourceId}`);
    setError(null);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const resp = await fetch(`/api/v1/media/sources/${encodeURIComponent(sourceId)}/sync`, {
        method: 'POST',
        headers,
      });
      const data = (await resp.json()) as {
        error?: string;
        result?: { message: string; status: string };
      };
      if (!resp.ok) throw new Error(data.error || 'Source sync failed.');
      setNotice(data.result?.message || 'Source synchronized.');
      await loadAllPipelineData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Source sync failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegisterSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('create-source');
    setError(null);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const resp = await fetch('/api/v1/media/sources', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: srcName,
          provider: srcProvider,
          sourceCategory: srcCategory,
          officialWebsite: srcWebsite,
          apiEndpoint: srcEndpoint,
          authMethod: srcAuthMethod,
          attributionRequirements: srcAttribution,
          rateLimitMaxPerHour: srcRateLimit,
          redistributionAllowed: true,
        }),
      });
      const data = (await resp.json()) as { error?: string; source?: MediaSourceRecord };
      if (!resp.ok) throw new Error(data.error || 'Unable to register source.');
      setSrcName('');
      setSrcProvider('');
      setSrcWebsite('');
      setSrcEndpoint('');
      setSrcAttribution('');
      setNotice(`Registered authorised source "${data.source?.name}".`);
      await loadAllPipelineData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Source registration failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrepareOAuthUrl = async (provider: 'meta' | 'tiktok') => {
    setBusyAction(`oauth-${provider}`);
    setError(null);
    try {
      const headers = await authHeaders();
      const resp = await fetch(`/api/v1/oauth/${provider}/url`, { headers });
      const data = (await resp.json()) as {
        configured?: boolean;
        url?: string;
        callbackUrl?: string;
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || 'Unable to prepare OAuth URL.');
      const updater = (prev: OAuthProviderState | null): OAuthProviderState | null =>
        prev ? { ...prev, authUrl: data.url || null, configured: Boolean(data.configured) } : prev;
      if (provider === 'meta') setMetaOAuth(updater);
      else setTiktokOAuth(updater);
      if (!data.configured) {
        setError(
          provider === 'meta'
            ? 'Configure META_CLIENT_ID and META_CLIENT_SECRET server secrets before launching Meta OAuth.'
            : 'Configure TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET server secrets before launching TikTok OAuth.'
        );
      } else {
        setNotice(`Generated browser-bound OAuth authorization link for ${provider.toUpperCase()}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OAuth initialization failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnectProvider = async (provider: 'meta' | 'tiktok') => {
    setBusyAction(`disc-${provider}`);
    setError(null);
    try {
      const headers = await authHeaders();
      const resp = await fetch(`/api/v1/oauth/${provider}/disconnect`, {
        method: 'POST',
        headers,
      });
      if (!resp.ok) throw new Error('Unable to disconnect provider.');
      setNotice(`Disconnected ${provider.toUpperCase()} OAuth tokens and cleared encrypted credentials.`);
      await loadAllPipelineData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Disconnect failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setBusyAction(`job-${jobId}`);
    setError(null);
    try {
      const headers = await authHeaders();
      const resp = await fetch(`/api/v1/media/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: 'POST',
        headers,
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || 'Job replay failed.');
      setNotice(`Dead-letter job ${jobId} replayed successfully.`);
      await loadAllPipelineData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to replay job.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleInspectOpenApi = async () => {
    setBusyAction('openapi');
    try {
      const resp = await fetch('/api/v1/media/openapi.json');
      const json = await resp.json();
      setOpenApiJson(JSON.stringify(json, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load OpenAPI 3.1.0 spec.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'editorial', label: `Editorial Review (${assets.filter((a) => a.publicationStatus === 'Awaiting review').length})` },
              { id: 'publishing', label: `Multi-Channel Publishing (${publications.length})` },
              { id: 'sources', label: `Sources & OAuth (${sources.length})` },
              { id: 'observability', label: `Analytics, DLQ & OpenAPI` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setDesk(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                desk === item.id
                  ? 'bg-[#D4AF37] text-[#090A0D]'
                  : 'border border-stone-200 dark:border-white/10 text-stone-700 dark:text-stone-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadAllPipelineData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-stone-200 dark:border-white/15 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Pipeline</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* DESK 1: STAGE 4 EDITORIAL VERIFICATION & MODERATION */}
      {desk === 'editorial' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Asset List */}
          <div className="lg:col-span-5 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
                Media Queue ({filteredAssets.length})
              </h3>
              <select
                aria-label="Filter media lifecycle status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1 text-xs rounded border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
              >
                <option value="ALL">All Statuses</option>
                {MEDIA_LIFECYCLE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {filteredAssets.map((asset) => {
                const isSelected = selectedAsset?.id === asset.id;
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => handleSelectAsset(asset)}
                    className={`w-full text-left p-3 rounded-lg border transition cursor-pointer space-y-1 ${
                      isSelected
                        ? 'border-[#D4AF37] bg-amber-50/50 dark:bg-[#D4AF37]/10'
                        : 'border-stone-200 dark:border-white/10 hover:border-stone-300 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-amber-700 dark:text-[#D4AF37] uppercase">
                        {asset.mediaType} · {asset.publicationStatus}
                      </span>
                      {asset.isConfidentialEvidence && (
                        <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300">
                          <Lock className="w-3 h-3" /> Confidential Vault
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA] line-clamp-1">
                      {asset.title}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">
                      {asset.editorialClassification} · {asset.sourceName || asset.sourceId}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Editorial Inspector & Decision Form */}
          <div className="lg:col-span-7 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
            {!selectedAsset ? (
              <p className="text-xs text-stone-500">Select a media asset to inspect and review.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 dark:border-white/10 pb-3">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-emerald-700 dark:text-[#10B981]">
                      Asset ID: {selectedAsset.id} · Cache Epoch v{selectedAsset.cacheEpoch}
                    </div>
                    <h3 className="font-editorial text-xl font-semibold text-stone-900 dark:text-[#F4F1EA]">
                      {selectedAsset.title}
                    </h3>
                    <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
                      {selectedAsset.description}
                    </p>
                  </div>

                  {!selectedAsset.isConfidentialEvidence && (
                    <button
                      type="button"
                      onClick={handleRunAiAdvisory}
                      disabled={busyAction === 'ai'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D4AF37]/50 text-amber-800 dark:text-[#D4AF37] cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{busyAction === 'ai' ? 'Analyzing...' : 'Advisory AI Check'}</span>
                    </button>
                  )}
                </div>

                {/* Compliance & Attribution Snapshot */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 space-y-1">
                    <div className="font-mono text-[10px] uppercase text-stone-500">Attribution &amp; License</div>
                    <div className="font-semibold text-stone-900 dark:text-[#F4F1EA]">
                      {selectedAsset.attribution?.creatorName || selectedAsset.uploaderName}
                    </div>
                    <div className="text-stone-600 dark:text-stone-400">
                      {selectedAsset.attribution?.attributionText || 'Attribution missing'}
                    </div>
                    <div className="font-mono text-[11px] text-emerald-700 dark:text-[#10B981]">
                      Consent: {selectedAsset.attribution?.consentConfirmed ? 'Verified' : 'Missing'} ·{' '}
                      {selectedAsset.license?.licenseCode || 'CC-BY-4.0'}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 space-y-1">
                    <div className="font-mono text-[10px] uppercase text-stone-500">Technical &amp; Security</div>
                    <div className="font-mono text-[11px]">
                      MIME: {selectedAsset.mimeType} ({Math.round(selectedAsset.fileSize / 1024)} KB)
                    </div>
                    <div className="font-mono text-[11px] truncate">
                      SHA-256: {selectedAsset.contentHash.slice(0, 20)}...
                    </div>
                    <div className="text-[11px] text-stone-500">
                      Storage: {selectedAsset.storageRef}
                    </div>
                  </div>
                </div>

                {selectedAsset.isConfidentialEvidence && (
                  <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-50 dark:bg-rose-950/25 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      Confidential survivor intake vault: AI processing, public feeds, and external social publishing are permanently blocked. Access requires Org Admin authorization or expiring HMAC signed URLs.
                    </span>
                  </div>
                )}

                {selectedAsset.metadata?.aiSummary && (
                  <div className="p-3 rounded-lg border border-[#D4AF37]/30 bg-amber-50/40 dark:bg-[#D4AF37]/5 text-xs space-y-1">
                    <div className="font-mono text-[10px] uppercase text-amber-800 dark:text-[#D4AF37]">
                      Advisory AI Note (Human Verification Required)
                    </div>
                    <p className="text-stone-700 dark:text-stone-300">{selectedAsset.metadata.aiSummary}</p>
                    {selectedAsset.metadata.aiRiskFlag && (
                      <div className="text-rose-700 dark:text-rose-300 font-medium">
                        Risk Flag: {selectedAsset.metadata.aiRiskFlag}
                      </div>
                    )}
                  </div>
                )}

                {/* Editorial Transition Form */}
                <form onSubmit={handleSubmitEditorialReview} className="space-y-3 pt-2 border-t border-stone-200 dark:border-white/10">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="ed-decision" className="block text-xs font-semibold mb-1">
                        Lifecycle Decision
                      </label>
                      <select
                        id="ed-decision"
                        value={reviewDecision}
                        onChange={(e) => setReviewDecision(e.target.value as MediaLifecycleStatus)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                      >
                        <option value="Approved">Approved</option>
                        <option value="Published">Published (Live CDN Bump)</option>
                        <option value="Restricted">Restricted (Signed Access Only)</option>
                        <option value="Rejected">Rejected</option>
                        <option value="Removed">Removed</option>
                        <option value="Archived">Archived</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="ed-class" className="block text-xs font-semibold mb-1">
                        Editorial Verification Label
                      </label>
                      <select
                        id="ed-class"
                        value={reviewClass}
                        onChange={(e) => setReviewClass(e.target.value as EditorialClassification)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                      >
                        {EDITORIAL_CLASSIFICATIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="ed-reason" className="block text-xs font-semibold mb-1">
                      Mandatory Audit Reason
                    </label>
                    <input
                      id="ed-reason"
                      required
                      minLength={3}
                      value={reviewReason}
                      onChange={(e) => setReviewReason(e.target.value)}
                      placeholder="e.g. Verified source attribution & rights clearance confirmed"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                    />
                  </div>

                  <div>
                    <label htmlFor="ed-notes" className="block text-xs font-semibold mb-1">
                      Verification Notes
                    </label>
                    <textarea
                      id="ed-notes"
                      rows={2}
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="Document corroboration links, redactions, or legal checks..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                    />
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={copyrightChecked}
                        onChange={(e) => setCopyrightChecked(e.target.checked)}
                      />
                      <span>Copyright &amp; Attribution Verified</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentChecked}
                        onChange={(e) => setConsentChecked(e.target.checked)}
                      />
                      <span>Survivor / Uploader Consent Verified</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={busyAction === 'review'}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#D4AF37] text-[#090A0D] cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{busyAction === 'review' ? 'Applying Decision...' : 'Record Editorial Review'}</span>
                  </button>
                </form>

                {selectedAsset.moderationEvents.length > 0 && (
                  <div className="pt-3 border-t border-stone-200 dark:border-white/10 space-y-1.5">
                    <div className="text-[11px] font-mono uppercase text-stone-500">
                      Immutable Moderation Trail
                    </div>
                    <div className="space-y-1 max-h-28 overflow-y-auto text-[11px]">
                      {selectedAsset.moderationEvents.map((ev) => (
                        <div key={ev.id} className="flex justify-between gap-2 text-stone-600 dark:text-stone-400">
                          <span>
                            {ev.fromStatus} → <strong>{ev.toStatus}</strong> ({ev.reason})
                          </span>
                          <span className="font-mono shrink-0">{ev.actorEmail}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* DESK 2: STAGE 5 MULTI-CHANNEL & SOCIAL PUBLISHING */}
      {desk === 'publishing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handlePublishDispatch}
            className="lg:col-span-5 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3"
          >
            <h3 className="text-sm font-display font-bold text-stone-900 dark:text-[#D4AF37] flex items-center gap-2">
              <Send className="w-4 h-4" />
              <span>Dispatch Multi-Channel Publication</span>
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Only approved public assets appear below. Confidential evidence is blocked from all publishing destinations.
            </p>

            <div>
              <label htmlFor="pub-asset" className="block text-xs font-semibold mb-1">
                Approved Media Asset
              </label>
              <select
                id="pub-asset"
                required
                value={pubAssetId}
                onChange={(e) => setPubAssetId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
              >
                {publishableAssets.length === 0 ? (
                  <option value="">No approved public assets available</option>
                ) : (
                  publishableAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      [{a.mediaType}] {a.title}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="pub-channel" className="block text-xs font-semibold mb-1">
                Destination Channel
              </label>
              <select
                id="pub-channel"
                value={pubChannel}
                onChange={(e) => setPubChannel(e.target.value as MediaChannelTarget)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
              >
                {(Object.keys(MEDIA_CHANNEL_LABELS) as MediaChannelTarget[]).map((ch) => (
                  <option key={ch} value={ch}>
                    {MEDIA_CHANNEL_LABELS[ch]}
                  </option>
                ))}
              </select>
            </div>

            {channelWarning && (
              <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
                {channelWarning}
              </div>
            )}

            <div>
              <label htmlFor="pub-caption" className="block text-xs font-semibold mb-1">
                Caption / Dispatch Copy
              </label>
              <textarea
                id="pub-caption"
                rows={3}
                value={pubCaption}
                onChange={(e) => setPubCaption(e.target.value)}
                placeholder={selectedPubAsset?.description || 'Write clear, factual dispatch caption...'}
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="pub-tags" className="block text-xs font-semibold mb-1">
                  Hashtags
                </label>
                <input
                  id="pub-tags"
                  value={pubHashtags}
                  onChange={(e) => setPubHashtags(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                />
              </div>
              <div>
                <label htmlFor="pub-schedule" className="block text-xs font-semibold mb-1">
                  Schedule (Optional)
                </label>
                <input
                  id="pub-schedule"
                  type="datetime-local"
                  value={pubScheduledFor}
                  onChange={(e) => setPubScheduledFor(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pub-link" className="block text-xs font-semibold mb-1">
                Attribution / Case Record Link (HTTPS)
              </label>
              <input
                id="pub-link"
                type="url"
                value={pubLink}
                onChange={(e) => setPubLink(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
              />
            </div>

            <button
              type="submit"
              disabled={!pubAssetId || Boolean(channelWarning) || busyAction === 'publish'}
              className="w-full py-2.5 rounded-lg text-xs font-semibold bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] disabled:opacity-50 cursor-pointer"
            >
              {busyAction === 'publish' ? 'Dispatching...' : 'Publish / Schedule to Channel'}
            </button>
          </form>

          {/* Publications History & Retries */}
          <div className="lg:col-span-7 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
            <h3 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
              Channel Publication History ({publications.length})
            </h3>
            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {publications.length === 0 ? (
                <p className="text-xs text-stone-500">No publications recorded yet.</p>
              ) : (
                publications.map((pub) => (
                  <div
                    key={pub.id}
                    className="p-3 rounded-lg border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-[#090A0D] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-mono text-[11px] flex flex-wrap items-center gap-2">
                        <span className="text-amber-700 dark:text-[#D4AF37]">
                          {MEDIA_CHANNEL_LABELS[pub.channelTarget] || pub.channelTarget}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            pub.status === 'published'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#10B981]'
                              : pub.status === 'failed'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {pub.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="font-semibold text-stone-900 dark:text-[#F4F1EA] truncate">
                        {pub.assetTitle || pub.assetId}
                      </div>
                      <p className="text-stone-600 dark:text-stone-400 line-clamp-1">{pub.caption}</p>
                      {pub.errorMessage && (
                        <p className="text-rose-700 dark:text-rose-300 text-[11px]">{pub.errorMessage}</p>
                      )}
                    </div>

                    {pub.status === 'failed' && (
                      <button
                        type="button"
                        onClick={() => void handleRetryPublication(pub.id)}
                        disabled={busyAction === `pub-${pub.id}`}
                        className="px-3 py-1.5 rounded border border-rose-500/40 text-rose-700 dark:text-rose-300 font-semibold shrink-0 cursor-pointer"
                      >
                        Retry Dispatch ({pub.retryCount})
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* DESK 3: CONFIGURABLE 10-CATEGORY SOURCE REGISTRY & OAUTH CONNECTORS */}
      {desk === 'sources' && (
        <div className="space-y-5">
          {/* Authorised Social OAuth Connectors */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {([metaOAuth, tiktokOAuth].filter(Boolean) as OAuthProviderState[]).map((oauth) => {
              const anyConnected = oauth.connectors.some((c) => c.status === 'connected');
              return (
                <div
                  key={oauth.provider}
                  className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-mono uppercase text-amber-700 dark:text-[#D4AF37] flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>
                          {oauth.provider === 'meta' ? 'Meta Graph (Instagram + Facebook)' : 'TikTok API v2'}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA] mt-1">
                        Status:{' '}
                        {anyConnected
                          ? 'Connected via OAuth'
                          : oauth.configured
                            ? 'Server Credentials Ready (Awaiting OAuth Connect)'
                            : 'Not Connected (Server Client Secrets Unconfigured)'}
                      </div>
                    </div>
                  </div>

                  <div className="p-2.5 rounded bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 text-[11px] font-mono break-all">
                    Callback URI: {oauth.callbackUrl}
                  </div>

                  {oauth.connectors.map((conn) => (
                    <div key={conn.id} className="text-xs text-stone-600 dark:text-stone-400 flex justify-between">
                      <span>
                        {conn.provider}: <strong>{conn.accountHandle || conn.status}</strong>
                      </span>
                      <span className="font-mono text-[11px]">{conn.tokenHealth}</span>
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handlePrepareOAuthUrl(oauth.provider)}
                      disabled={busyAction === `oauth-${oauth.provider}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#D4AF37] text-[#090A0D] cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Prepare OAuth Connect Link</span>
                    </button>

                    {oauth.authUrl && oauth.configured && (
                      <a
                        href={oauth.authUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-700 text-white"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Authorize in {oauth.provider.toUpperCase()}</span>
                      </a>
                    )}

                    {anyConnected && (
                      <button
                        type="button"
                        onClick={() => void handleDisconnectProvider(oauth.provider)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-500/40 text-rose-700 dark:text-rose-300 cursor-pointer"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>Disconnect</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Source Registry Table */}
            <div className="lg:col-span-7 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-4 space-y-3">
              <h3 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA] flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#10B981]" />
                <span>Authorised Source Registry ({sources.length} Sources · 10 Categories)</span>
              </h3>
              <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                {sources.map((src) => {
                  const canSync = src.apiEndpoint.startsWith('https://');
                  return (
                    <div
                      key={src.id}
                      className="p-3 rounded-lg border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-[#090A0D] space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-stone-900 dark:text-[#F4F1EA]">
                          {src.name}
                        </span>
                        <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-[#D4AF37]/35 text-amber-800 dark:text-[#D4AF37]">
                          {src.sourceCategory}
                        </span>
                      </div>
                      <div className="text-[11px] text-stone-600 dark:text-stone-400">
                        Provider: {src.provider} · Auth: {src.authMethod} · Status: {src.connectionStatus}
                      </div>
                      <div className="text-[11px] text-stone-500">
                        Rate Limit: {src.rateLimitRemaining}/{src.rateLimitMaxPerHour} remaining · Attribution:{' '}
                        {src.attributionRequirements}
                      </div>
                      {canSync && (
                        <button
                          type="button"
                          onClick={() => void handleSyncSource(src.id)}
                          disabled={busyAction === `sync-${src.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border border-emerald-500/40 text-emerald-800 dark:text-[#10B981] cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{busyAction === `sync-${src.id}` ? 'Syncing...' : 'Sync Feed Now'}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Register Authorised Source */}
            <form
              onSubmit={handleRegisterSource}
              className="lg:col-span-5 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3"
            >
              <h3 className="text-sm font-display font-bold text-stone-900 dark:text-[#D4AF37]">
                Register Authorised Source / RSS Feed
              </h3>
              <div>
                <label htmlFor="src-name" className="block text-xs font-semibold mb-1">
                  Source Name
                </label>
                <input
                  id="src-name"
                  required
                  value={srcName}
                  onChange={(e) => setSrcName(e.target.value)}
                  placeholder="e.g. Parliament Public Hearings RSS"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="src-provider" className="block text-xs font-semibold mb-1">
                    Provider
                  </label>
                  <input
                    id="src-provider"
                    required
                    value={srcProvider}
                    onChange={(e) => setSrcProvider(e.target.value)}
                    placeholder="e.g. Parliament RSA"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                  />
                </div>
                <div>
                  <label htmlFor="src-cat" className="block text-xs font-semibold mb-1">
                    Category
                  </label>
                  <select
                    id="src-cat"
                    value={srcCategory}
                    onChange={(e) => setSrcCategory(e.target.value as SourceCategory)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                  >
                    {SOURCE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="src-web" className="block text-xs font-semibold mb-1">
                  Official Website (HTTPS)
                </label>
                <input
                  id="src-web"
                  type="url"
                  required
                  value={srcWebsite}
                  onChange={(e) => setSrcWebsite(e.target.value)}
                  placeholder="https://www.parliament.gov.za"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                />
              </div>
              <div>
                <label htmlFor="src-ep" className="block text-xs font-semibold mb-1">
                  Feed / API Endpoint (HTTPS)
                </label>
                <input
                  id="src-ep"
                  type="url"
                  required
                  value={srcEndpoint}
                  onChange={(e) => setSrcEndpoint(e.target.value)}
                  placeholder="https://www.parliament.gov.za/rss"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="src-auth" className="block text-xs font-semibold mb-1">
                    Auth Method
                  </label>
                  <input
                    id="src-auth"
                    value={srcAuthMethod}
                    onChange={(e) => setSrcAuthMethod(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                  />
                </div>
                <div>
                  <label htmlFor="src-rate" className="block text-xs font-semibold mb-1">
                    Hourly Rate Limit
                  </label>
                  <input
                    id="src-rate"
                    type="number"
                    min={5}
                    max={1000}
                    value={srcRateLimit}
                    onChange={(e) => setSrcRateLimit(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="src-attr" className="block text-xs font-semibold mb-1">
                  Mandatory Attribution Policy
                </label>
                <input
                  id="src-attr"
                  required
                  value={srcAttribution}
                  onChange={(e) => setSrcAttribution(e.target.value)}
                  placeholder="Credit source name & preserve original public link"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                />
              </div>
              <button
                type="submit"
                disabled={busyAction === 'create-source'}
                className="w-full py-2.5 rounded-lg text-xs font-semibold bg-[#D4AF37] text-[#090A0D] cursor-pointer"
              >
                Register Authorised Source
              </button>
            </form>
          </div>
        </div>
      )}

      {/* DESK 4: PIPELINE OBSERVABILITY, DLQ & OPENAPI 3.1.0 */}
      {desk === 'observability' && (
        <div className="space-y-5">
          {analytics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Assets Ingested', value: analytics.totalAssetsIngested },
                { label: 'Processing Success', value: `${analytics.processingSuccessRatePct}%` },
                { label: 'Moderation Queue', value: analytics.moderationQueueVolume },
                { label: 'Dead Letter Queue', value: analytics.deadLetterCount },
                { label: 'Avg Processing', value: `${analytics.avgProcessingTimeMs} ms` },
                { label: 'Storage Used', value: `${Math.round(analytics.storageUsageBytes / 1024)} KB` },
                { label: 'CDN / Stream Hits', value: analytics.cdnDeliveryHits },
                { label: 'Signed Vault Grants', value: analytics.signedAccessGrants },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="p-3.5 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A]"
                >
                  <div className="text-[11px] font-mono uppercase text-stone-500">{kpi.label}</div>
                  <div className="text-xl font-bold text-stone-900 dark:text-[#F4F1EA] mt-0.5">
                    {kpi.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Worker Queue & DLQ */}
            <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-4 space-y-3">
              <h3 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#10B981]" />
                <span>Worker Queue &amp; Dead-Letter Recovery ({jobs.length})</span>
              </h3>
              <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
                {jobs.length === 0 ? (
                  <p className="text-stone-500">No runtime ingestion jobs logged in current window.</p>
                ) : (
                  jobs.map((job) => (
                    <div
                      key={job.id}
                      className="p-2.5 rounded border border-stone-200 dark:border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] text-[#D4AF37] truncate">
                          {job.id} · {job.status} (Attempt {job.attempts}/{job.maxAttempts})
                        </div>
                        <div className="text-stone-600 dark:text-stone-400 truncate">{job.stage}</div>
                        {job.errorMessage && (
                          <div className="text-rose-600 dark:text-rose-300 text-[11px] truncate">
                            {job.errorMessage}
                          </div>
                        )}
                      </div>
                      {(job.deadLettered || job.status === 'failed') && (
                        <button
                          type="button"
                          onClick={() => void handleRetryJob(job.id)}
                          className="px-2.5 py-1 rounded border border-amber-500/40 text-amber-800 dark:text-[#D4AF37] font-semibold shrink-0 cursor-pointer"
                        >
                          Replay DLQ
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* OpenAPI 3.1.0 Contract */}
            <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA] flex items-center gap-2">
                  <FileCode2 className="w-4 h-4 text-[#D4AF37]" />
                  <span>OpenAPI 3.1.0 Media API Contract</span>
                </h3>
                <button
                  type="button"
                  onClick={handleInspectOpenApi}
                  className="px-3 py-1 rounded text-xs font-semibold border border-[#D4AF37]/40 text-amber-800 dark:text-[#D4AF37] cursor-pointer"
                >
                  {busyAction === 'openapi' ? 'Loading...' : 'Load Spec'}
                </button>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Live machine-readable contract endpoint:{' '}
                <a
                  href="/api/v1/media/openapi.json"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono underline text-emerald-700 dark:text-[#10B981]"
                >
                  /api/v1/media/openapi.json
                </a>
              </p>
              {openApiJson && (
                <pre className="p-3 rounded-lg bg-stone-950 text-stone-200 text-[11px] font-mono max-h-60 overflow-auto">
                  {openApiJson}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
