export type SocialProviderId = 'meta' | 'tiktok' | 'x' | 'linkedin';

export type MetaAuthArchitectureId =
  | 'instagram_login'
  | 'facebook_login'
  | 'unified_system_user';

export interface MetaAuthArchitectureSpec {
  id: MetaAuthArchitectureId;
  integrationPath: string;
  apiHost: 'graph.instagram.com' | 'graph.facebook.com';
  fbPageRequired: boolean;
  tokenFamily: string;
  scopes: string[];
  tokenLifespanDays: number;
  capabilities: string;
  recommended: boolean;
}

export interface SocialOAuthStatusSummary {
  provider: SocialProviderId;
  label: string;
  configured: boolean;
  connected: boolean;
  callbackUrl: string;
  authProtocol: 'OAuth 2.0' | 'OAuth 2.0 + PKCE';
  accountHandle: string | null;
  tokenHealth: 'healthy' | 'expiring_soon' | 'unconfigured' | 'connected';
  tokenExpiresAt: string | null;
  grantedScopes: string[];
  lastRefreshedAt: string | null;
  activeAuthPath?: string;
}

export interface InstagramContainerStep {
  stepNumber: 1 | 2 | 3;
  name: string;
  endpoint: string;
  method: 'POST' | 'GET';
  status: 'completed' | 'in_progress' | 'pending' | 'failed';
  detail: string;
}

export interface InstagramContainerJobRecord {
  id: string;
  igUserId: string;
  mediaKind: 'IMAGE' | 'REELS' | 'CAROUSEL';
  mediaUrl: string;
  carouselItemCount: number;
  caption: string;
  containerId: string | null;
  containerStatusCode: 'EXPIRED' | 'ERROR' | 'FINISHED' | 'IN_PROGRESS' | 'PUBLISHED' | 'SIMULATED';
  publishedMediaId: string | null;
  mode: 'live_api' | 'preflight_simulation';
  steps: InstagramContainerStep[];
  createdAt: string;
}

export interface TokenLifecycleJobStatus {
  id: string;
  label: string;
  cadence: string;
  provider: SocialProviderId | 'all';
  lastRunAt: string;
  nextRunAt: string;
  status: 'scheduled' | 'healthy' | 'attention_needed';
  detail: string;
}

export interface CanonicalSocialPost {
  id: string;
  provider: 'instagram' | 'tiktok' | 'x' | 'linkedin' | 'facebook' | 'powerdev';
  externalPostId: string;
  authorHandle: string;
  authorDisplayName: string;
  authorVerified: boolean;
  bodyClean: string;
  bodyOriginal: string;
  mediaType: 'image' | 'video' | 'carousel' | 'text';
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  permalink: string;
  hashtags: string[];
  mentions: string[];
  entities: Array<{ text: string; category: 'Location' | 'Statute' | 'Institution' | 'Topic' }>;
  sentiment: 'Constructive' | 'Urgent' | 'Neutral' | 'Critical';
  slangDetected: boolean;
  nlpRoute: 'Domain-Adapted RoBERTa' | 'Standard Low-Overhead NLP';
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  publishedAt: string;
  ingestedAt: string;
  attributionRequired: string;
  sourceOrigin: 'live_oauth' | 'canonical_civic_feed';
}

export interface NormalizedSocialProfile {
  id: string;
  provider: CanonicalSocialPost['provider'];
  handle: string;
  displayName: string;
  accountType: 'Business' | 'Creator' | 'Civic Organization' | 'Public Institution';
  followersCount: number;
  postCount: number;
  verified: boolean;
  syncStatus: string;
  lastSyncedAt: string;
}

export interface AdaptiveNlpStageResult {
  inputText: string;
  sourcePlatform: CanonicalSocialPost['provider'];
  stage1Collection: {
    bufferedQueueId: string;
    rateLimitFallbackUsed: boolean;
    latencyMs: number;
  };
  stage2Preprocessing: {
    strippedUrls: string[];
    regexNormalizedText: string;
    slangTokensFound: string[];
    slangGateTriggered: boolean;
    selectedModelPath: 'Domain-Adapted RoBERTa' | 'Standard Low-Overhead NLP';
  };
  stage3Extraction: {
    hashtags: string[];
    mentions: string[];
    entities: Array<{ text: string; category: 'Location' | 'Statute' | 'Institution' | 'Topic' }>;
  };
  stage4CanonicalPost: CanonicalSocialPost;
}

export interface PlatformRateQuotaSpec {
  provider: 'instagram' | 'x' | 'linkedin' | 'tiktok';
  label: string;
  enforcedLimitLabel: string;
  windowLabel: string;
  maxRequestsInWindow: number;
  usedInWindow: number;
  remainingInWindow: number;
  dailyPostsMax: number | null;
  dailyPostsUsed: number;
  http429Count: number;
  lifecycleConstraint: string;
  lastResetAt: string;
  last429At: string | null;
}

export interface UnifiedPublishingJob {
  id: string;
  clientRequestId: string;
  platforms: Array<'instagram' | 'facebook' | 'tiktok' | 'x' | 'linkedin' | 'powerdev_feed'>;
  caption: string;
  mediaUrl: string | null;
  mediaKind: 'image' | 'video' | 'text';
  privacyLevel: 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'SELF_ONLY';
  status: 'queued' | 'completed' | 'partial_or_blocked' | 'rate_limited';
  perPlatformResults: Array<{
    platform: string;
    status: 'published' | 'blocked_unauthorised' | 'preflight_validated' | 'rate_limited_429';
    externalId: string | null;
    message: string;
  }>;
  createdBy: string;
  createdAt: string;
}

export interface McpToolDescriptor {
  name: string;
  category: 'read_feed' | 'publishing' | 'governance' | 'nlp';
  description: string;
  inputSchema: Record<string, unknown>;
}
