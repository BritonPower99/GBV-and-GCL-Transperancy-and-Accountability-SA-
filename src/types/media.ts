export type SourceCategory =
  | 'POWERDEV Member Upload'
  | 'Editorial & Journalist Upload'
  | 'Community Submission'
  | 'RSS & Atom Feed'
  | 'Public-Interest News API'
  | 'Meta Instagram API'
  | 'TikTok API'
  | 'Facebook Graph API'
  | 'Government & Public Institution'
  | 'NGO, NPO & Civil Society';

export const SOURCE_CATEGORIES: SourceCategory[] = [
  'POWERDEV Member Upload',
  'Editorial & Journalist Upload',
  'Community Submission',
  'RSS & Atom Feed',
  'Public-Interest News API',
  'Meta Instagram API',
  'TikTok API',
  'Facebook Graph API',
  'Government & Public Institution',
  'NGO, NPO & Civil Society',
];

export type MediaLifecycleStatus =
  | 'Received'
  | 'Quarantined'
  | 'Processing'
  | 'Awaiting review'
  | 'Approved'
  | 'Published'
  | 'Rejected'
  | 'Restricted'
  | 'Removed'
  | 'Archived';

export const MEDIA_LIFECYCLE_STATUSES: MediaLifecycleStatus[] = [
  'Received',
  'Quarantined',
  'Processing',
  'Awaiting review',
  'Approved',
  'Published',
  'Rejected',
  'Restricted',
  'Removed',
  'Archived',
];

export type EditorialClassification =
  | 'Officially published information'
  | 'Independently verified reporting'
  | 'Community-submitted material'
  | 'Allegations awaiting investigation'
  | 'Editorial opinion'
  | 'Unverified or disputed information';

export const EDITORIAL_CLASSIFICATIONS: EditorialClassification[] = [
  'Officially published information',
  'Independently verified reporting',
  'Community-submitted material',
  'Allegations awaiting investigation',
  'Editorial opinion',
  'Unverified or disputed information',
];

export type MediaChannelTarget =
  | 'news_feed'
  | 'article_page'
  | 'community_feed'
  | 'image_gallery'
  | 'video_reel'
  | 'audio_podcast'
  | 'campaign_page'
  | 'search_results'
  | 'instagram'
  | 'tiktok'
  | 'facebook';

export const MEDIA_CHANNEL_LABELS: Record<MediaChannelTarget, string> = {
  news_feed: 'POWERDEV News Feed',
  article_page: 'Article Pages',
  community_feed: 'Community Feed',
  image_gallery: 'Image Galleries',
  video_reel: 'Vertical Video Reels',
  audio_podcast: 'Audio & Podcasts',
  campaign_page: 'Campaign Pages',
  search_results: 'Search Index',
  instagram: 'Instagram (Meta API)',
  tiktok: 'TikTok (API v2)',
  facebook: 'Facebook (Meta Graph)',
};

export interface MediaSourceRecord {
  id: string;
  name: string;
  provider: string;
  sourceCategory: SourceCategory;
  officialWebsite: string;
  apiEndpoint: string;
  authMethod: string;
  connectionStatus: string;
  permissionsScopes: string[];
  lastSyncAt: string | null;
  nextSyncAt: string | null;
  rateLimitMaxPerHour: number;
  rateLimitRemaining: number;
  rateLimitResetAt: string | null;
  reliabilityStatus: string;
  editorialReviewStatus: string;
  termsUrl: string;
  attributionRequirements: string;
  redistributionAllowed: boolean;
  enabled: boolean;
  connector?: MediaConnectorSummary | null;
}

export interface MediaConnectorSummary {
  id: string;
  sourceId: string;
  provider: string;
  accountHandle: string | null;
  status: 'not_connected' | 'oauth_configured' | 'connected' | 'expiring_soon' | 'revoked' | 'error';
  tokenExpiresAt: string | null;
  tokenHealth: string;
  grantedScopes: string[];
  rateLimitRemaining: number | null;
  rateLimitResetAt: string | null;
  lastError: string | null;
  lastRefreshedAt: string | null;
  oauthConfigured: boolean;
}

export interface MediaDerivativeRecord {
  id: string;
  assetId: string;
  variant: string;
  storageRef: string;
  deliveryUrl: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  bitrateKbps: number | null;
  sizeBytes: number;
  waveformPeaks: number[] | null;
}

export interface MediaTranscriptSegment {
  startSec: number;
  endSec: number;
  text: string;
}

export interface MediaCaptionCue {
  startSec: number;
  endSec: number;
  line: string;
}

export interface MediaReviewRecord {
  id: string;
  assetId: string;
  reviewerEmail: string;
  decision: MediaLifecycleStatus;
  editorialClassification: EditorialClassification;
  verificationNotes: string;
  copyrightChecked: boolean;
  consentChecked: boolean;
  reason: string;
  reviewedAt: string;
}

export interface MediaModerationEventRecord {
  id: string;
  assetId: string;
  actorEmail: string;
  fromStatus: string;
  toStatus: string;
  eventType: string;
  reason: string;
  createdAt: string;
}

export interface MediaPublicationRecord {
  id: string;
  assetId: string;
  assetTitle?: string;
  channelTarget: MediaChannelTarget;
  status: 'scheduled' | 'queued' | 'published' | 'failed' | 'canceled';
  caption: string;
  hashtags: string[];
  attributionLink: string | null;
  scheduledFor: string | null;
  publishedAt: string | null;
  externalPostId: string | null;
  externalPostUrl: string | null;
  errorMessage: string | null;
  retryCount: number;
  createdByEmail: string;
  createdAt: string;
}

export interface MediaAssetFull {
  id: string;
  sourceId: string;
  sourceName?: string;
  sourceCategory?: SourceCategory;
  uploaderUid: string | null;
  uploaderName: string;
  categorySlug: string;
  title: string;
  description: string;
  mediaType: 'image' | 'video' | 'audio' | 'document';
  storageRef: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  contentHash: string;
  canonicalUrl: string | null;
  providerItemId: string | null;
  perceptualFingerprint: string | null;
  processingStatus: MediaLifecycleStatus;
  publicationStatus: MediaLifecycleStatus;
  moderationState: MediaLifecycleStatus;
  editorialClassification: EditorialClassification;
  privacyClassification: 'Public' | 'Restricted' | 'Confidential';
  retentionPolicy: string;
  isConfidentialEvidence: boolean;
  signedUrlRequired: boolean;
  cdnUrl: string | null;
  cacheEpoch: number;
  viewCount: number;
  engagementCount: number;
  ingestedAt: string;
  createdAt: string;
  updatedAt: string;
  derivatives: MediaDerivativeRecord[];
  tags: string[];
  attribution: {
    creatorName: string;
    organizationName: string;
    sourceUrl: string | null;
    attributionText: string;
    consentConfirmed: boolean;
    copyrightCleared: boolean;
  } | null;
  license: {
    licenseCode: string;
    licenseName: string;
    usageRights: string;
    downloadPermitted: boolean;
    redistributionPermitted: boolean;
  } | null;
  metadata: {
    languageCode: string;
    accessibilityAlt: string;
    ocrText: string | null;
    codecInfo: string | null;
    exifSummary: Record<string, unknown>;
    aiSummary: string | null;
    aiSuggestedTopics: string[];
    aiSensitivityFlag: string | null;
    aiRiskFlag: string | null;
    aiAdvisoryOnly: boolean;
  } | null;
  transcript: {
    language: string;
    method: string;
    fullText: string;
    segments: MediaTranscriptSegment[];
  } | null;
  captions: {
    language: string;
    format: string;
    cues: MediaCaptionCue[];
  } | null;
  reviews: MediaReviewRecord[];
  moderationEvents: MediaModerationEventRecord[];
  publications: MediaPublicationRecord[];
}

export interface MediaIngestionJobRecord {
  id: string;
  assetId: string | null;
  sourceId: string;
  idempotencyKey: string;
  ingestionChannel: string;
  stage: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  deadLettered: boolean;
  processingTimeMs: number | null;
  duplicateOfAssetId: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MediaSyncLogRecord {
  id: string;
  sourceId: string;
  connectorId: string | null;
  status: string;
  itemsDiscovered: number;
  itemsIngested: number;
  duplicatesSkipped: number;
  rateLimitRemaining: number | null;
  durationMs: number;
  errorMessage: string | null;
  syncedAt: string;
}

export interface MediaProcessingErrorRecord {
  id: string;
  jobId: string | null;
  assetId: string | null;
  stage: string;
  errorCode: string;
  errorMessage: string;
  retryable: boolean;
  deadLettered: boolean;
  resolved: boolean;
  createdAt: string;
}

export interface MediaAnalyticsSummary {
  totalAssetsIngested: number;
  awaitingProcessing: number;
  processingSuccessRatePct: number;
  processingFailureRatePct: number;
  queueDepth: number;
  deadLetterCount: number;
  avgProcessingTimeMs: number;
  storageUsageBytes: number;
  moderationQueueVolume: number;
  publishedCount: number;
  restrictedCount: number;
  totalViews: number;
  totalEngagements: number;
  publishingSuccessRatePct: number;
  publishingFailureRatePct: number;
  rateLimitEventsCount: number;
  cdnDeliveryHits: number;
  signedAccessGrants: number;
  statusBreakdown: Array<{ status: string; count: number }>;
  sourceHealth: Array<{
    sourceId: string;
    name: string;
    provider: string;
    connectionStatus: string;
    rateLimitRemaining: number;
    rateLimitMaxPerHour: number;
    lastSyncAt: string | null;
  }>;
  recentSyncLogs: MediaSyncLogRecord[];
  recentErrors: MediaProcessingErrorRecord[];
}
