import type { Express, Request, Response } from 'express';
import type { CanonicalSocialPost, UnifiedPublishingJob } from '../types/social.ts';
import {
  buildSocialIntegrationOverview,
  executeSocialMcpTool,
  exportSocialArchive,
  getNormalizedSocialFeed,
  getNormalizedSocialProfiles,
  getRateGovernanceSnapshot,
  ingestAndNormalizeSocialPost,
  listUnifiedPublishingJobs,
  SOCIAL_MCP_TOOLS,
  submitUnifiedPublishingJob,
} from '../services/social/gatewayService.ts';
import { executeInstagramContainerLifecycle } from '../services/media/connectorService.ts';
import { MEDIA_OPENAPI_SPEC } from '../services/media/openApiSpec.ts';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function registerSocialIntegrationRoutes(app: Express): void {
  // OpenAPI 3.1.0 Contract (AFEA Root Alias)
  app.get('/api/v1/openapi.json', (_req: Request, res: Response) => {
    res.json(MEDIA_OPENAPI_SPEC);
  });

  // Aggregated Social APIs & Web Integration overview
  app.get('/api/v1/social/overview', async (_req: Request, res: Response) => {
    try {
      const overview = await buildSocialIntegrationOverview();
      res.json({ ok: true, overview });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to load social integration overview.',
      });
    }
  });

  // Category 3 Unified Middleware Cached Feed
  app.get('/api/v1/social/feed', (req: Request, res: Response) => {
    const provider = req.query.provider ? String(req.query.provider) : undefined;
    const hashtag = req.query.hashtag ? String(req.query.hashtag) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;

    const feed = getNormalizedSocialFeed({ provider, hashtag, search });
    res.json({ ok: true, ...feed });
  });

  app.get('/api/v1/social/profiles', (_req: Request, res: Response) => {
    res.json({ ok: true, profiles: getNormalizedSocialProfiles() });
  });

  // Category 2 Adaptive 4-Stage NLP/NER Normalizer
  app.post('/api/v1/social/ingest/normalize', (req: Request, res: Response) => {
    const body = req.body || {};
    const rawText = String(body.rawText || '').trim();
    if (rawText.length < 4 || rawText.length > 4000) {
      return res
        .status(400)
        .json({ error: 'Input social post text must be between 4 and 4000 characters.' });
    }

    const rawPlatform = String(body.platform || 'x').toLowerCase();
    const validPlatforms: CanonicalSocialPost['provider'][] = [
      'instagram',
      'tiktok',
      'x',
      'linkedin',
      'facebook',
      'powerdev',
    ];
    const platform = validPlatforms.includes(rawPlatform as CanonicalSocialPost['provider'])
      ? (rawPlatform as CanonicalSocialPost['provider'])
      : 'x';

    const result = ingestAndNormalizeSocialPost({
      rawText,
      platform,
      authorHandle: body.authorHandle ? String(body.authorHandle).slice(0, 60) : undefined,
      authorDisplayName: body.authorDisplayName
        ? String(body.authorDisplayName).slice(0, 80)
        : undefined,
      mediaType:
        body.mediaType === 'video' || body.mediaType === 'image' || body.mediaType === 'carousel'
          ? body.mediaType
          : 'text',
      rateLimitFallbackUsed: Boolean(body.rateLimitFallbackUsed),
    });

    return res.status(201).json({ ok: true, result });
  });

  // Category 1.2 — 3-Step Instagram Container Publishing Lifecycle
  app.post('/api/v1/social/instagram/containers', async (req: Request, res: Response) => {
    const body = req.body || {};
    const mediaKind =
      body.mediaKind === 'REELS' || body.mediaKind === 'CAROUSEL' ? body.mediaKind : 'IMAGE';
    const mediaUrl = String(body.mediaUrl || '').trim();
    const caption = String(body.caption || '').trim();
    const igUserId = body.igUserId ? String(body.igUserId) : 'me';

    if (caption.length < 3 || caption.length > 2200) {
      return res.status(400).json({ error: 'Instagram caption must be between 3 and 2200 characters.' });
    }

    try {
      const job = await executeInstagramContainerLifecycle({
        igUserId,
        mediaKind,
        mediaUrl,
        caption,
        carouselChildUrls: Array.isArray(body.carouselChildUrls)
          ? body.carouselChildUrls.map((u: unknown) => String(u))
          : undefined,
      });
      return res.status(201).json({ ok: true, job });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Instagram container validation failed.',
      });
    }
  });

  // Category 3 Unified Asynchronous Cross-Platform Publishing Jobs
  app.get('/api/v1/social/publishing/jobs', (_req: Request, res: Response) => {
    res.json({ ok: true, jobs: listUnifiedPublishingJobs() });
  });

  app.post('/api/v1/social/publishing/jobs', async (req: Request, res: Response) => {
    const body = req.body || {};
    const validTargets = new Set([
      'instagram',
      'facebook',
      'tiktok',
      'x',
      'linkedin',
      'powerdev_feed',
    ]);
    const platforms = Array.isArray(body.platforms)
      ? (body.platforms
          .map((p: unknown) => String(p))
          .filter((p: string) => validTargets.has(p)) as UnifiedPublishingJob['platforms'])
      : [];

    try {
      const outcome = await submitUnifiedPublishingJob({
        clientRequestId: String(body.clientRequestId || ''),
        platforms,
        caption: String(body.caption || ''),
        mediaUrl: body.mediaUrl ? String(body.mediaUrl) : null,
        mediaKind:
          body.mediaKind === 'video' || body.mediaKind === 'image' ? body.mediaKind : 'text',
        privacyLevel:
          body.privacyLevel === 'MUTUAL_FOLLOW_FRIENDS' || body.privacyLevel === 'SELF_ONLY'
            ? body.privacyLevel
            : 'PUBLIC_TO_EVERYONE',
        createdBy: String(body.createdBy || 'Civic Desk').slice(0, 80),
      });
      return res.status(outcome.deduplicated ? 200 : 201).json({ ok: true, ...outcome });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to submit publishing job.',
      });
    }
  });

  // Category 4 Rate Governance & Open Export (CSV / JSON)
  app.get('/api/v1/social/governance', (_req: Request, res: Response) => {
    res.json({ ok: true, governance: getRateGovernanceSnapshot() });
  });

  app.get('/api/v1/social/export', (req: Request, res: Response) => {
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    const exported = exportSocialArchive(format);
    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.body);
  });

  // Category 3 MCP Server Manifest & Execution Surface
  app.get('/api/v1/social/mcp/manifest', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      serverName: 'powerdev-social-gateway-mcp',
      protocolVersion: '2025-03-26',
      tools: SOCIAL_MCP_TOOLS,
    });
  });

  app.post('/api/v1/social/mcp/tools/:tool', async (req: Request, res: Response) => {
    try {
      const result = await executeSocialMcpTool(
        req.params.tool,
        (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>
      );
      return res.json({ ok: true, ...result });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'MCP tool execution failed.',
      });
    }
  });

  // Category 3.2 Browser Embedding Modality: Cross-Origin Sandboxed iFrame Endpoint
  app.get('/embed/social-feed', (req: Request, res: Response) => {
    const providerFilter = req.query.provider ? String(req.query.provider) : 'all';
    const theme = req.query.theme === 'light' ? 'light' : 'dark';
    const feed = getNormalizedSocialFeed({ provider: providerFilter });
    const bg = theme === 'light' ? '#FAF9F6' : '#0B0D12';
    const cardBg = theme === 'light' ? '#FFFFFF' : '#12141A';
    const textPrimary = theme === 'light' ? '#1C1917' : '#F4F1EA';
    const textMuted = theme === 'light' ? '#57534E' : '#A8A29E';
    const border = theme === 'light' ? 'rgba(0,0,0,0.1)' : 'rgba(212,175,55,0.22)';

    const cardsHtml = feed.posts
      .slice(0, 6)
      .map(
        (post) => `
      <article style="background:${cardBg};border:1px solid ${border};border-radius:10px;padding:12px 14px;margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
          <strong style="font-size:13px;color:${textPrimary};">${escapeHtml(post.authorDisplayName)} <span style="font-weight:400;color:${textMuted};">${escapeHtml(post.authorHandle)}</span></strong>
          <span style="font-size:11px;font-family:monospace;color:#D4AF37;text-transform:uppercase;">${escapeHtml(post.provider)} · ${escapeHtml(post.sentiment)}</span>
        </div>
        <p style="font-size:12.5px;line-height:1.5;color:${textPrimary};margin:0 0 8px 0;">${escapeHtml(post.bodyClean)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;font-size:11px;color:${textMuted};">
          <span>${escapeHtml(post.hashtags.join(' ') || '#TransparencySA')}</span>
          <span style="margin-left:auto;">${post.likesCount} likes · ${post.sharesCount} shares</span>
        </div>
      </article>`
      )
      .join('\n');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>POWERDEV Normalized Social Feed Embed</title>
  </head>
  <body style="margin:0;padding:12px;background:${bg};color:${textPrimary};font-family:system-ui,-apple-system,sans-serif;">
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid ${border};">
      <span style="font-size:12px;font-weight:700;letter-spacing:0.04em;color:#D4AF37;">GBV &amp; GCL CIVIC SOCIAL FEED · SANDBOXED EMBED</span>
      <span style="font-size:11px;color:${textMuted};">${feed.posts.length} cached posts</span>
    </header>
    ${cardsHtml || `<p style="font-size:12px;color:${textMuted};">No normalized posts match filter.</p>`}
  </body>
</html>`);
  });
}
