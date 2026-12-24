-- POWERDEV GBV & GCL Enterprise Media Data Pipeline — Initial PostgreSQL Migration

CREATE TABLE IF NOT EXISTS "users" (
  "id" serial PRIMARY KEY NOT NULL,
  "uid" text NOT NULL UNIQUE,
  "email" text NOT NULL,
  "display_name" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_sources" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "provider" text NOT NULL,
  "source_category" text NOT NULL,
  "official_website" text NOT NULL,
  "api_endpoint" text NOT NULL,
  "auth_method" text NOT NULL,
  "connection_status" text DEFAULT 'configured' NOT NULL,
  "permissions_scopes" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "last_sync_at" timestamp,
  "next_sync_at" timestamp,
  "rate_limit_max_per_hour" integer DEFAULT 60 NOT NULL,
  "rate_limit_remaining" integer DEFAULT 60 NOT NULL,
  "rate_limit_reset_at" timestamp,
  "reliability_status" text DEFAULT 'Editorial Review Required' NOT NULL,
  "editorial_review_status" text DEFAULT 'Verified' NOT NULL,
  "terms_url" text NOT NULL,
  "attribution_requirements" text NOT NULL,
  "redistribution_allowed" boolean DEFAULT false NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_connectors" (
  "id" text PRIMARY KEY NOT NULL,
  "source_id" text NOT NULL REFERENCES "media_sources"("id") ON DELETE CASCADE,
  "provider" text NOT NULL,
  "account_handle" text,
  "status" text DEFAULT 'not_connected' NOT NULL,
  "encrypted_access_token" text,
  "encrypted_refresh_token" text,
  "token_expires_at" timestamp,
  "token_health" text DEFAULT 'unconfigured' NOT NULL,
  "granted_scopes" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "rate_limit_remaining" integer,
  "rate_limit_reset_at" timestamp,
  "last_error" text,
  "last_refreshed_at" timestamp,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_categories" (
  "id" text PRIMARY KEY NOT NULL,
  "slug" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "description" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_assets" (
  "id" text PRIMARY KEY NOT NULL,
  "source_id" text NOT NULL REFERENCES "media_sources"("id"),
  "uploader_uid" text,
  "uploader_name" text DEFAULT 'Citizen Contributor' NOT NULL,
  "category_slug" text DEFAULT 'public-oversight' NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "media_type" text NOT NULL,
  "storage_ref" text NOT NULL,
  "original_filename" text NOT NULL,
  "mime_type" text NOT NULL,
  "file_size" integer DEFAULT 0 NOT NULL,
  "duration_sec" integer,
  "width" integer,
  "height" integer,
  "content_hash" text NOT NULL,
  "canonical_url" text,
  "provider_item_id" text,
  "perceptual_fingerprint" text,
  "processing_status" text DEFAULT 'Received' NOT NULL,
  "publication_status" text DEFAULT 'Received' NOT NULL,
  "moderation_state" text DEFAULT 'Awaiting review' NOT NULL,
  "editorial_classification" text DEFAULT 'Community-submitted material' NOT NULL,
  "privacy_classification" text DEFAULT 'Public' NOT NULL,
  "retention_policy" text DEFAULT 'Standard 7-Year Oversight' NOT NULL,
  "is_confidential_evidence" boolean DEFAULT false NOT NULL,
  "signed_url_required" boolean DEFAULT false NOT NULL,
  "cdn_url" text,
  "cache_epoch" integer DEFAULT 1 NOT NULL,
  "view_count" integer DEFAULT 0 NOT NULL,
  "engagement_count" integer DEFAULT 0 NOT NULL,
  "ingested_at" timestamp DEFAULT now() NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_media_assets_content_hash" ON "media_assets" ("content_hash");
CREATE INDEX IF NOT EXISTS "idx_media_assets_pub_status" ON "media_assets" ("publication_status");

CREATE TABLE IF NOT EXISTS "media_ingestion_jobs" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text REFERENCES "media_assets"("id") ON DELETE SET NULL,
  "source_id" text NOT NULL REFERENCES "media_sources"("id"),
  "idempotency_key" text NOT NULL UNIQUE,
  "ingestion_channel" text NOT NULL,
  "stage" text DEFAULT 'Stage 1 — Ingestion Gateway' NOT NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "max_attempts" integer DEFAULT 3 NOT NULL,
  "dead_lettered" boolean DEFAULT false NOT NULL,
  "processing_time_ms" integer,
  "duplicate_of_asset_id" text,
  "error_message" text,
  "payload_meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_derivatives" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "variant" text NOT NULL,
  "storage_ref" text NOT NULL,
  "delivery_url" text NOT NULL,
  "mime_type" text NOT NULL,
  "width" integer,
  "height" integer,
  "bitrate_kbps" integer,
  "size_bytes" integer DEFAULT 0 NOT NULL,
  "waveform_peaks" jsonb,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_metadata" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL UNIQUE REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "language_code" text DEFAULT 'en-ZA' NOT NULL,
  "accessibility_alt" text DEFAULT '' NOT NULL,
  "ocr_text" text,
  "codec_info" text,
  "exif_summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "ai_summary" text,
  "ai_suggested_topics" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "ai_sensitivity_flag" text,
  "ai_risk_flag" text,
  "ai_advisory_only" boolean DEFAULT true NOT NULL,
  "search_document" text DEFAULT '' NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_attributions" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL UNIQUE REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "creator_name" text NOT NULL,
  "organization_name" text NOT NULL,
  "source_url" text,
  "attribution_text" text NOT NULL,
  "consent_confirmed" boolean DEFAULT true NOT NULL,
  "copyright_cleared" boolean DEFAULT false NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_licenses" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL UNIQUE REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "license_code" text DEFAULT 'CC-BY-4.0' NOT NULL,
  "license_name" text DEFAULT 'Creative Commons Attribution 4.0' NOT NULL,
  "usage_rights" text NOT NULL,
  "download_permitted" boolean DEFAULT true NOT NULL,
  "redistribution_permitted" boolean DEFAULT false NOT NULL,
  "expires_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_transcripts" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "language" text DEFAULT 'en-ZA' NOT NULL,
  "method" text DEFAULT 'editorial' NOT NULL,
  "full_text" text NOT NULL,
  "segments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_captions" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "language" text DEFAULT 'en-ZA' NOT NULL,
  "format" text DEFAULT 'vtt' NOT NULL,
  "cues" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_tags" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "tag" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_reviews" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "reviewer_uid" text NOT NULL,
  "reviewer_email" text NOT NULL,
  "decision" text NOT NULL,
  "editorial_classification" text NOT NULL,
  "verification_notes" text NOT NULL,
  "copyright_checked" boolean DEFAULT false NOT NULL,
  "consent_checked" boolean DEFAULT false NOT NULL,
  "reason" text NOT NULL,
  "reviewed_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_moderation_events" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "actor_email" text NOT NULL,
  "from_status" text NOT NULL,
  "to_status" text NOT NULL,
  "event_type" text NOT NULL,
  "reason" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_publications" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "channel_target" text NOT NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "caption" text DEFAULT '' NOT NULL,
  "hashtags" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "attribution_link" text,
  "scheduled_for" timestamp,
  "published_at" timestamp,
  "external_post_id" text,
  "external_post_url" text,
  "error_message" text,
  "retry_count" integer DEFAULT 0 NOT NULL,
  "created_by_email" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_sync_logs" (
  "id" text PRIMARY KEY NOT NULL,
  "source_id" text NOT NULL REFERENCES "media_sources"("id") ON DELETE CASCADE,
  "connector_id" text,
  "status" text NOT NULL,
  "items_discovered" integer DEFAULT 0 NOT NULL,
  "items_ingested" integer DEFAULT 0 NOT NULL,
  "duplicates_skipped" integer DEFAULT 0 NOT NULL,
  "rate_limit_remaining" integer,
  "duration_ms" integer DEFAULT 0 NOT NULL,
  "error_message" text,
  "synced_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_processing_errors" (
  "id" text PRIMARY KEY NOT NULL,
  "job_id" text REFERENCES "media_ingestion_jobs"("id") ON DELETE CASCADE,
  "asset_id" text REFERENCES "media_assets"("id") ON DELETE SET NULL,
  "stage" text NOT NULL,
  "error_code" text NOT NULL,
  "error_message" text NOT NULL,
  "retryable" boolean DEFAULT true NOT NULL,
  "dead_lettered" boolean DEFAULT false NOT NULL,
  "resolved" boolean DEFAULT false NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_access_logs" (
  "id" text PRIMARY KEY NOT NULL,
  "asset_id" text NOT NULL REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "actor_uid" text,
  "access_type" text NOT NULL,
  "is_signed_url" boolean DEFAULT false NOT NULL,
  "status_code" integer DEFAULT 200 NOT NULL,
  "accessed_at" timestamp DEFAULT now() NOT NULL
);
