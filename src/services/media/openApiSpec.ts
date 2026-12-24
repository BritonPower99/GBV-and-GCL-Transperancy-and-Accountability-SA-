export const MEDIA_OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'POWERDEV Enterprise Media Pipeline & Social Web Integration API (AFEA)',
    version: '1.1.0',
    description:
      'Event-driven 5-stage media ingestion, security scanning, multi-channel publishing, Adaptive 4-Stage NLP/NER ingestion, Meta 3-Step Container Publishing, TikTok/X/LinkedIn OAuth 2.0 + PKCE, Rate Governance, Web Embeds, and MCP AI Agent Server for GBV & GCL Transparency and Accountability.',
    contact: {
      name: 'PowerDevIntegrations (EST. 1999)',
      email: 'powerdevintegrations@gmail.com',
    },
  },
  servers: [{ url: '/api/v1' }],
  paths: {
    '/media': {
      get: {
        summary: 'List media assets (public feeds exclude restricted & confidential evidence)',
        parameters: [
          { name: 'channel', in: 'query', schema: { type: 'string' } },
          { name: 'mediaType', in: 'query', schema: { type: 'string' } },
          { name: 'classification', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'scope', in: 'query', schema: { type: 'string', enum: ['public', 'admin'] } },
        ],
        responses: { '200': { description: 'Hydrated media assets list' } },
      },
    },
    '/media/uploads': {
      post: {
        summary: 'Stage 1-3 Media Ingestion Gateway (validation, dedup, quarantine/promote, derivatives)',
        responses: {
          '201': { description: 'Media ingested and queued/processed' },
          '400': { description: 'Validation or consent check failed' },
        },
      },
    },
    '/media/sources': {
      get: { summary: 'List 10-category configurable media source registry & connector statuses' },
      post: { summary: 'Register an authorised RSS, API, or partner source (Org Admin required)' },
    },
    '/media/sources/{id}/sync': {
      post: { summary: 'Trigger rate-limit-aware sync for an authorised source (Org Admin required)' },
    },
    '/media/jobs': {
      get: { summary: 'Inspect ingestion job queue, attempts, and dead-letter queue (Org Admin required)' },
    },
    '/media/jobs/{jobId}/retry': {
      post: { summary: 'Retry a failed or dead-lettered processing job (Org Admin required)' },
    },
    '/media/analytics': {
      get: { summary: 'Pipeline observability KPIs: queue depth, DLQ, storage, moderation volume, CDN/signed hits' },
    },
    '/media/openapi.json': {
      get: { summary: 'Serve unified OpenAPI 3.1.0 AFEA specification document' },
    },
    '/media/stream/{id}': {
      get: { summary: 'Stream media derivative or original bytes with HTTP Range support & HMAC signed URL verification for restricted assets' },
    },
    '/media/{id}': {
      get: { summary: 'Fetch single media asset metadata, derivatives, transcripts, and audit logs' },
    },
    '/media/{id}/review': {
      post: { summary: 'Stage 4 Editorial Verification & Moderation transition (Org Admin required)' },
    },
    '/media/{id}/publish': {
      post: { summary: 'Stage 5 Multi-Channel & Social Publishing Queue dispatch (Org Admin required)' },
    },
    '/media/{id}/ai-analyze': {
      post: { summary: 'Optional Gemini AI advisory analysis (blocked for confidential evidence; Org Admin required)' },
    },
    '/media/publications': {
      get: { summary: 'List scheduled, published, and failed channel publications' },
    },
    '/media/publications/{pubId}/retry': {
      post: { summary: 'Retry a failed social or channel publication job (Org Admin required)' },
    },
    '/oauth/{provider}/url': {
      get: {
        summary: 'Generate browser-bound CSRF state nonce cookie, optional PKCE S256 challenge, and OAuth URL for Meta, TikTok, X, or LinkedIn',
      },
    },
    '/oauth/{provider}/status': {
      get: { summary: 'Check Meta, TikTok, X, or LinkedIn connector connection, scope, and token expiry health' },
    },
    '/oauth/{provider}/disconnect': {
      post: { summary: 'Revoke and clear connector tokens (Org Admin + Origin verified)' },
    },
    '/social/overview': {
      get: { summary: 'Retrieve full Social Media APIs & Web Integration status, Meta auth paths, token jobs, quotas, and MCP manifest' },
    },
    '/social/feed': {
      get: { summary: 'Fetch TTL-cached normalized canonical social posts (filtered by provider, hashtag, or search)' },
    },
    '/social/profiles': {
      get: { summary: 'List normalized cross-platform creator and institutional profiles' },
    },
    '/social/ingest/normalize': {
      post: { summary: 'Execute Adaptive 4-Stage NLP/NER normalization (Regex -> Slang Gate -> NER -> Canonical JSON)' },
    },
    '/social/instagram/containers': {
      post: { summary: 'Execute or preflight-validate the 3-step Instagram Container Publishing Flow (POST /media -> status_code -> media_publish)' },
    },
    '/social/publishing/jobs': {
      get: { summary: 'List unified multi-platform async publishing jobs' },
      post: { summary: 'Submit unified async publishing job with clientRequestId idempotency and rate-quota checks' },
    },
    '/social/governance': {
      get: { summary: 'Inspect platform quotas (Instagram 200/day, X 450/15m, LinkedIn 10/day, TikTok) and HTTP 429 incident logs' },
    },
    '/social/export': {
      get: { summary: 'Export normalized social posts and analytics in open CSV or JSON formats (vendor lock-in prevention)' },
    },
    '/social/mcp/manifest': {
      get: { summary: 'Expose MCP Server tool descriptors for AI agent workflows' },
    },
    '/social/mcp/tools/{tool}': {
      post: { summary: 'Invoke a Social MCP server tool (fetch_normalized_posts, normalize_post_nlp4, queue_unified_publish_job, etc.)' },
    },
  },
} as const;
