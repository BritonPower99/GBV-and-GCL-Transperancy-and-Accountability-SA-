import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 1. media_sources
export const mediaSources = pgTable('media_sources', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  provider: text('provider').notNull(),
  sourceCategory: text('source_category').notNull(),
  officialWebsite: text('official_website').notNull(),
  apiEndpoint: text('api_endpoint').notNull(),
  authMethod: text('auth_method').notNull(),
  connectionStatus: text('connection_status').notNull().default('configured'),
  permissionsScopes: jsonb('permissions_scopes').$type<string[]>().notNull().default([]),
  lastSyncAt: timestamp('last_sync_at'),
  nextSyncAt: timestamp('next_sync_at'),
  rateLimitMaxPerHour: integer('rate_limit_max_per_hour').notNull().default(60),
  rateLimitRemaining: integer('rate_limit_remaining').notNull().default(60),
  rateLimitResetAt: timestamp('rate_limit_reset_at'),
  reliabilityStatus: text('reliability_status').notNull().default('Editorial Review Required'),
  editorialReviewStatus: text('editorial_review_status').notNull().default('Verified'),
  termsUrl: text('terms_url').notNull(),
  attributionRequirements: text('attribution_requirements').notNull(),
  redistributionAllowed: boolean('redistribution_allowed').notNull().default(false),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. media_connectors
export const mediaConnectors = pgTable('media_connectors', {
  id: text('id').primaryKey(),
  sourceId: text('source_id')
    .references(() => mediaSources.id, { onDelete: 'cascade' })
    .notNull(),
  provider: text('provider').notNull(),
  accountHandle: text('account_handle'),
  status: text('status').notNull().default('not_connected'),
  encryptedAccessToken: text('encrypted_access_token'),
  encryptedRefreshToken: text('encrypted_refresh_token'),
  tokenExpiresAt: timestamp('token_expires_at'),
  tokenHealth: text('token_health').notNull().default('unconfigured'),
  grantedScopes: jsonb('granted_scopes').$type<string[]>().notNull().default([]),
  rateLimitRemaining: integer('rate_limit_remaining'),
  rateLimitResetAt: timestamp('rate_limit_reset_at'),
  lastError: text('last_error'),
  lastRefreshedAt: timestamp('last_refreshed_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. media_categories
export const mediaCategories = pgTable('media_categories', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. media_assets
export const mediaAssets = pgTable(
  'media_assets',
  {
    id: text('id').primaryKey(),
    sourceId: text('source_id')
      .references(() => mediaSources.id)
      .notNull(),
    uploaderUid: text('uploader_uid'),
    uploaderName: text('uploader_name').notNull().default('Citizen Contributor'),
    categorySlug: text('category_slug').notNull().default('public-oversight'),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    mediaType: text('media_type').notNull(), // image | video | audio | document
    storageRef: text('storage_ref').notNull(),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull().default(0),
    durationSec: integer('duration_sec'),
    width: integer('width'),
    height: integer('height'),
    contentHash: text('content_hash').notNull(),
    canonicalUrl: text('canonical_url'),
    providerItemId: text('provider_item_id'),
    perceptualFingerprint: text('perceptual_fingerprint'),
    processingStatus: text('processing_status').notNull().default('Received'),
    publicationStatus: text('publication_status').notNull().default('Received'),
    moderationState: text('moderation_state').notNull().default('Awaiting review'),
    editorialClassification: text('editorial_classification')
      .notNull()
      .default('Community-submitted material'),
    privacyClassification: text('privacy_classification').notNull().default('Public'),
    retentionPolicy: text('retention_policy').notNull().default('Standard 7-Year Oversight'),
    isConfidentialEvidence: boolean('is_confidential_evidence').notNull().default(false),
    signedUrlRequired: boolean('signed_url_required').notNull().default(false),
    cdnUrl: text('cdn_url'),
    cacheEpoch: integer('cache_epoch').notNull().default(1),
    viewCount: integer('view_count').notNull().default(0),
    engagementCount: integer('engagement_count').notNull().default(0),
    ingestedAt: timestamp('ingested_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_media_assets_content_hash').on(table.contentHash),
    index('idx_media_assets_pub_status').on(table.publicationStatus),
  ]
);

// 5. media_ingestion_jobs
export const mediaIngestionJobs = pgTable('media_ingestion_jobs', {
  id: text('id').primaryKey(),
  assetId: text('asset_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
  sourceId: text('source_id')
    .references(() => mediaSources.id)
    .notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  ingestionChannel: text('ingestion_channel').notNull(),
  stage: text('stage').notNull().default('Stage 1 — Ingestion Gateway'),
  status: text('status').notNull().default('queued'),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  deadLettered: boolean('dead_lettered').notNull().default(false),
  processingTimeMs: integer('processing_time_ms'),
  duplicateOfAssetId: text('duplicate_of_asset_id'),
  errorMessage: text('error_message'),
  payloadMeta: jsonb('payload_meta').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 6. media_derivatives
export const mediaDerivatives = pgTable('media_derivatives', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull(),
  variant: text('variant').notNull(), // thumbnail | responsive_480 | responsive_960 | hls_720p | hls_360p | audio_128k | waveform
  storageRef: text('storage_ref').notNull(),
  deliveryUrl: text('delivery_url').notNull(),
  mimeType: text('mime_type').notNull(),
  width: integer('width'),
  height: integer('height'),
  bitrateKbps: integer('bitrate_kbps'),
  sizeBytes: integer('size_bytes').notNull().default(0),
  waveformPeaks: jsonb('waveform_peaks').$type<number[]>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. media_metadata
export const mediaMetadata = pgTable('media_metadata', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  languageCode: text('language_code').notNull().default('en-ZA'),
  accessibilityAlt: text('accessibility_alt').notNull().default(''),
  ocrText: text('ocr_text'),
  codecInfo: text('codec_info'),
  exifSummary: jsonb('exif_summary').$type<Record<string, unknown>>().notNull().default({}),
  aiSummary: text('ai_summary'),
  aiSuggestedTopics: jsonb('ai_suggested_topics').$type<string[]>().notNull().default([]),
  aiSensitivityFlag: text('ai_sensitivity_flag'),
  aiRiskFlag: text('ai_risk_flag'),
  aiAdvisoryOnly: boolean('ai_advisory_only').notNull().default(true),
  searchDocument: text('search_document').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 8. media_attributions
export const mediaAttributions = pgTable('media_attributions', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  creatorName: text('creator_name').notNull(),
  organizationName: text('organization_name').notNull(),
  sourceUrl: text('source_url'),
  attributionText: text('attribution_text').notNull(),
  consentConfirmed: boolean('consent_confirmed').notNull().default(true),
  copyrightCleared: boolean('copyright_cleared').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. media_licenses
export const mediaLicenses = pgTable('media_licenses', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  licenseCode: text('license_code').notNull().default('CC-BY-4.0'),
  licenseName: text('license_name').notNull().default('Creative Commons Attribution 4.0'),
  usageRights: text('usage_rights').notNull(),
  downloadPermitted: boolean('download_permitted').notNull().default(true),
  redistributionPermitted: boolean('redistribution_permitted').notNull().default(false),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. media_transcripts
export const mediaTranscripts = pgTable('media_transcripts', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull(),
  language: text('language').notNull().default('en-ZA'),
  method: text('method').notNull().default('editorial'),
  fullText: text('full_text').notNull(),
  segments: jsonb('segments')
    .$type<Array<{ startSec: number; endSec: number; text: string }>>()
    .notNull()
    .default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 11. media_captions
export const mediaCaptions = pgTable('media_captions', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull(),
  language: text('language').notNull().default('en-ZA'),
  format: text('format').notNull().default('vtt'),
  cues: jsonb('cues')
    .$type<Array<{ startSec: number; endSec: number; line: string }>>()
    .notNull()
    .default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. media_tags
export const mediaTags = pgTable('media_tags', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull(),
  tag: text('tag').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 13. media_reviews
export const mediaReviews = pgTable('media_reviews', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull(),
  reviewerUid: text('reviewer_uid').notNull(),
  reviewerEmail: text('reviewer_email').notNull(),
  decision: text('decision').notNull(),
  editorialClassification: text('editorial_classification').notNull(),
  verificationNotes: text('verification_notes').notNull(),
  copyrightChecked: boolean('copyright_checked').notNull().default(false),
  consentChecked: boolean('consent_checked').notNull().default(false),
  reason: text('reason').notNull(),
  reviewedAt: timestamp('reviewed_at').defaultNow().notNull(),
});

// 14. media_moderation_events
export const mediaModerationEvents = pgTable('media_moderation_events', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull(),
  actorEmail: text('actor_email').notNull(),
  fromStatus: text('from_status').notNull(),
  toStatus: text('to_status').notNull(),
  eventType: text('event_type').notNull(),
  reason: text('reason').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. media_publications
export const mediaPublications = pgTable('media_publications', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull(),
  channelTarget: text('channel_target').notNull(),
  status: text('status').notNull().default('queued'), // scheduled | queued | published | failed | canceled
  caption: text('caption').notNull().default(''),
  hashtags: jsonb('hashtags').$type<string[]>().notNull().default([]),
  attributionLink: text('attribution_link'),
  scheduledFor: timestamp('scheduled_for'),
  publishedAt: timestamp('published_at'),
  externalPostId: text('external_post_id'),
  externalPostUrl: text('external_post_url'),
  errorMessage: text('error_message'),
  retryCount: integer('retry_count').notNull().default(0),
  createdByEmail: text('created_by_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 16. media_sync_logs
export const mediaSyncLogs = pgTable('media_sync_logs', {
  id: text('id').primaryKey(),
  sourceId: text('source_id')
    .references(() => mediaSources.id, { onDelete: 'cascade' })
    .notNull(),
  connectorId: text('connector_id'),
  status: text('status').notNull(), // success | partial | rate_limited | error
  itemsDiscovered: integer('items_discovered').notNull().default(0),
  itemsIngested: integer('items_ingested').notNull().default(0),
  duplicatesSkipped: integer('duplicates_skipped').notNull().default(0),
  rateLimitRemaining: integer('rate_limit_remaining'),
  durationMs: integer('duration_ms').notNull().default(0),
  errorMessage: text('error_message'),
  syncedAt: timestamp('synced_at').defaultNow().notNull(),
});

// 17. media_processing_errors
export const mediaProcessingErrors = pgTable('media_processing_errors', {
  id: text('id').primaryKey(),
  jobId: text('job_id').references(() => mediaIngestionJobs.id, { onDelete: 'cascade' }),
  assetId: text('asset_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
  stage: text('stage').notNull(),
  errorCode: text('error_code').notNull(),
  errorMessage: text('error_message').notNull(),
  retryable: boolean('retryable').notNull().default(true),
  deadLettered: boolean('dead_lettered').notNull().default(false),
  resolved: boolean('resolved').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 18. media_access_logs
export const mediaAccessLogs = pgTable('media_access_logs', {
  id: text('id').primaryKey(),
  assetId: text('asset_id')
    .references(() => mediaAssets.id, { onDelete: 'cascade' })
    .notNull(),
  actorUid: text('actor_uid'),
  accessType: text('access_type').notNull(), // view | stream | download | signed_access | denied
  isSignedUrl: boolean('is_signed_url').notNull().default(false),
  statusCode: integer('status_code').notNull().default(200),
  accessedAt: timestamp('accessed_at').defaultNow().notNull(),
});
