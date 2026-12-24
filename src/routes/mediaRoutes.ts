import type { Express, NextFunction, Request, Response } from 'express';
import type {
  EditorialClassification,
  MediaChannelTarget,
  MediaLifecycleStatus,
  SourceCategory,
} from '../types/media.ts';
import {
  EDITORIAL_CLASSIFICATIONS,
  MEDIA_LIFECYCLE_STATUSES,
  SOURCE_CATEGORIES,
} from '../types/media.ts';
import {
  applyEditorialReviewRepo,
  createMediaPublicationRepo,
  createMediaSourceRepo,
  getConnectorByProviderRepo,
  getMediaAnalyticsRepo,
  getMediaAssetByIdRepo,
  getOrCreateUser,
  listMediaAssetsRepo,
  listMediaJobsRepo,
  listMediaPublicationsRepo,
  listMediaSourcesRepo,
  recordAccessLogRepo,
  saveAiAdvisoryRepo,
  updatePublicationRepo,
} from '../db/mediaRepository.ts';
import {
  ingestMediaThroughPipeline,
  retryDeadLetterJob,
} from '../services/media/queueService.ts';
import { readObjectBuffer, verifyMediaSignedUrl } from '../services/media/storageService.ts';
import {
  buildExternalProviderAuthUrl,
  dispatchChannelPublication,
  exchangeExternalOAuthCode,
  getAppBaseUrl,
  syncMediaSourceById,
} from '../services/media/connectorService.ts';
import { analyzeMediaAssetWithGemini } from '../services/media/aiIntelligenceService.ts';
import { MEDIA_OPENAPI_SPEC } from '../services/media/openApiSpec.ts';
import { isSafeExternalHttpUrl } from '../utils/validation.ts';

export interface MediaRouteAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

export interface MediaRouteAuthDeps {
  verifyToken: (token: string) => Promise<MediaRouteAuthUser>;
  isOrgAdminEmail: (email: string) => boolean;
}

interface AuthedReq extends Request {
  verifiedUser?: MediaRouteAuthUser;
}

const VALID_CHANNELS = new Set<MediaChannelTarget>([
  'news_feed',
  'article_page',
  'community_feed',
  'image_gallery',
  'video_reel',
  'audio_podcast',
  'campaign_page',
  'search_results',
  'instagram',
  'tiktok',
  'facebook',
]);

function isOriginTrusted(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const appBase = getAppBaseUrl();
  if (origin === appBase) return true;
  if (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) return true;
  return false;
}

export function registerMediaPipelineRoutes(app: Express, authDeps: MediaRouteAuthDeps): void {
  const requireOrgAdmin = async (req: AuthedReq, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
      return res.status(401).json({ error: 'Organization authentication required.' });
    }
    try {
      const verified = await authDeps.verifyToken(match[1]);
      if (!verified.emailVerified || !authDeps.isOrgAdminEmail(verified.email)) {
        return res.status(403).json({ error: 'Organization Admin clearance required.' });
      }
      req.verifiedUser = verified;
      await getOrCreateUser(verified.uid, verified.email, verified.name).catch(() => null);
      return next();
    } catch (err) {
      return res.status(401).json({
        error: err instanceof Error ? err.message : 'Invalid bearer token.',
      });
    }
  };

  const tryVerifyOptionalAdmin = async (req: Request): Promise<MediaRouteAuthUser | null> => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) return null;
    try {
      const verified = await authDeps.verifyToken(match[1]);
      if (verified.emailVerified && authDeps.isOrgAdminEmail(verified.email)) {
        return verified;
      }
    } catch {
      // ignore invalid optional token
    }
    return null;
  };

  // --- OpenAPI 3.1.0 Contract ---
  app.get('/api/v1/media/openapi.json', (_req, res) => {
    res.json(MEDIA_OPENAPI_SPEC);
  });

  // --- Pipeline Observability & Analytics ---
  app.get('/api/v1/media/analytics', async (_req, res) => {
    try {
      const analytics = await getMediaAnalyticsRepo();
      res.json({ ok: true, analytics });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to compute media analytics.',
      });
    }
  });

  // --- Source Registry & Connectors ---
  app.get('/api/v1/media/sources', async (_req, res) => {
    try {
      const sources = await listMediaSourcesRepo();
      res.json({ ok: true, sources });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load media sources.',
      });
    }
  });

  app.post('/api/v1/media/sources', requireOrgAdmin, async (req: AuthedReq, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const provider = String(body.provider || '').trim();
    const sourceCategory = String(body.sourceCategory || '') as SourceCategory;
    const officialWebsite = String(body.officialWebsite || '').trim();
    const apiEndpoint = String(body.apiEndpoint || '').trim();
    const termsUrl = String(body.termsUrl || officialWebsite).trim();
    const attributionRequirements = String(body.attributionRequirements || '').trim();

    if (name.length < 3 || provider.length < 2) {
      return res.status(400).json({ error: 'Source name and provider are required.' });
    }
    if (!SOURCE_CATEGORIES.includes(sourceCategory)) {
      return res.status(400).json({ error: 'Invalid source category.' });
    }
    if (!isSafeExternalHttpUrl(officialWebsite) || !isSafeExternalHttpUrl(apiEndpoint)) {
      return res.status(400).json({ error: 'Valid HTTPS officialWebsite and apiEndpoint are required.' });
    }

    try {
      const created = await createMediaSourceRepo({
        name: name.slice(0, 120),
        provider: provider.slice(0, 80),
        sourceCategory,
        officialWebsite,
        apiEndpoint,
        authMethod: String(body.authMethod || 'Public Feed Attribution').slice(0, 60),
        termsUrl: isSafeExternalHttpUrl(termsUrl) ? termsUrl : officialWebsite,
        attributionRequirements:
          attributionRequirements.slice(0, 260) || `Mandatory source credit to ${name}.`,
        rateLimitMaxPerHour: Math.max(5, Math.min(1000, Number(body.rateLimitMaxPerHour || 60))),
        redistributionAllowed: Boolean(body.redistributionAllowed),
      });
      return res.status(201).json({ ok: true, source: created });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to register source.',
      });
    }
  });

  app.post('/api/v1/media/sources/:id/sync', requireOrgAdmin, async (req, res) => {
    try {
      const result = await syncMediaSourceById(req.params.id);
      return res.json({ ok: true, result });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Source synchronization failed.',
      });
    }
  });

  // --- Worker Queue & DLQ ---
  app.get('/api/v1/media/jobs', requireOrgAdmin, async (_req, res) => {
    try {
      const jobs = await listMediaJobsRepo();
      res.json({ ok: true, jobs });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to list ingestion jobs.',
      });
    }
  });

  app.post('/api/v1/media/jobs/:jobId/retry', requireOrgAdmin, async (req, res) => {
    try {
      const result = await retryDeadLetterJob(req.params.jobId);
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to retry job.',
      });
    }
  });

  // --- Multi-Channel Publications ---
  app.get('/api/v1/media/publications', requireOrgAdmin, async (_req, res) => {
    try {
      const publications = await listMediaPublicationsRepo();
      res.json({ ok: true, publications });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch publications.',
      });
    }
  });

  app.post('/api/v1/media/publications/:pubId/retry', requireOrgAdmin, async (req, res) => {
    try {
      const pubs = await listMediaPublicationsRepo();
      const pub = pubs.find((p) => p.id === req.params.pubId);
      if (!pub) return res.status(404).json({ error: 'Publication record not found.' });

      const dispatch = await dispatchChannelPublication({
        assetId: pub.assetId,
        channelTarget: pub.channelTarget,
        caption: pub.caption,
        hashtags: pub.hashtags,
        attributionLink: pub.attributionLink,
        scheduledFor: null,
      });

      const updated = await updatePublicationRepo(pub.id, {
        status: dispatch.status,
        externalPostId: dispatch.externalPostId,
        externalPostUrl: dispatch.externalPostUrl,
        errorMessage: dispatch.errorMessage,
        publishedAt: dispatch.publishedAt,
        incrementRetry: true,
      });

      return res.json({ ok: dispatch.status === 'published', publication: updated });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Publication retry failed.',
      });
    }
  });

  // --- Media Assets Catalog & Uploads ---
  app.get('/api/v1/media', async (req, res) => {
    const scope = String(req.query.scope || 'public');
    let includeRestricted = false;
    if (scope === 'admin') {
      const admin = await tryVerifyOptionalAdmin(req);
      if (!admin) {
        return res.status(403).json({ error: 'Organization Admin authorization required for admin scope.' });
      }
      includeRestricted = true;
    }

    try {
      const assets = await listMediaAssetsRepo({
        includeRestricted,
        channel: req.query.channel ? String(req.query.channel) : undefined,
        mediaType: req.query.mediaType ? String(req.query.mediaType) : undefined,
        editorialClassification: req.query.classification
          ? String(req.query.classification)
          : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        search: req.query.search ? String(req.query.search) : undefined,
      });
      return res.json({ ok: true, assets });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to list media assets.',
      });
    }
  });

  app.post('/api/v1/media/uploads', async (req, res) => {
    const body = req.body || {};
    const title = String(body.title || '').trim();
    const description = String(body.description || '').trim();
    const filename = String(body.filename || 'media_upload.bin').trim();
    const declaredMime = String(body.mimeType || 'application/octet-stream').trim();
    const contentBase64 = String(body.contentBase64 || '').trim();

    if (title.length < 3 || title.length > 180) {
      return res.status(400).json({ error: 'Media title must be between 3 and 180 characters.' });
    }
    if (!contentBase64) {
      return res.status(400).json({ error: 'Media file payload (contentBase64) is required.' });
    }

    let buffer: Buffer;
    try {
      const cleanB64 = contentBase64.includes('base64,')
        ? contentBase64.split('base64,')[1]
        : contentBase64;
      buffer = Buffer.from(cleanB64, 'base64');
    } catch {
      return res.status(400).json({ error: 'Invalid base64 media payload.' });
    }

    try {
      const outcome = await ingestMediaThroughPipeline(
        {
          sourceId: String(body.sourceId || 'src-community-upload'),
          ingestionChannel: 'rest_upload',
          idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey) : undefined,
          uploaderUid: body.uploaderUid ? String(body.uploaderUid).slice(0, 64) : null,
          uploaderName: String(body.uploaderName || 'Community Contributor').slice(0, 80),
          categorySlug: String(body.categorySlug || 'community-media').slice(0, 48),
          title,
          description: description.slice(0, 1200),
          filename,
          declaredMime,
          buffer,
          sourceUrl: body.sourceUrl ? String(body.sourceUrl) : null,
          attributionCreator: String(body.attributionCreator || body.uploaderName || 'Contributor').slice(0, 80),
          attributionOrg: String(body.attributionOrg || 'Community Witness').slice(0, 80),
          attributionText: String(body.attributionText || '').trim(),
          consentConfirmed: Boolean(body.consentConfirmed),
          licenseCode: String(body.licenseCode || 'CC-BY-4.0').slice(0, 40),
          editorialClassification: EDITORIAL_CLASSIFICATIONS.includes(body.editorialClassification)
            ? body.editorialClassification
            : 'Community-submitted material',
          privacyClassification:
            body.privacyClassification === 'Confidential' || body.privacyClassification === 'Restricted'
              ? body.privacyClassification
              : 'Public',
          isConfidentialEvidence: Boolean(body.isConfidentialEvidence),
          tags: Array.isArray(body.tags) ? body.tags.map((t: unknown) => String(t)) : [],
        },
        { skipAsyncDelay: true }
      );

      if (outcome.quarantined && outcome.errorCode) {
        return res.status(400).json({
          ok: false,
          quarantined: true,
          error: outcome.errorMessage,
          errorCode: outcome.errorCode,
          result: outcome,
        });
      }

      return res.status(201).json({ ok: true, result: outcome });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Media pipeline ingestion failed.',
      });
    }
  });

  // --- Media Delivery & Streaming (Range Support + HMAC Signed URLs) ---
  app.get('/api/v1/media/stream/:id', async (req, res) => {
    const assetId = req.params.id;
    const variant = String(req.query.variant || 'original');
    const expParam = req.query.exp ? String(req.query.exp) : undefined;
    const sigParam = req.query.sig ? String(req.query.sig) : undefined;

    try {
      const asset = await getMediaAssetByIdRepo(assetId, true);
      if (!asset) {
        return res.status(404).json({ error: 'Media asset not found.' });
      }

      const needsProtection =
        asset.signedUrlRequired ||
        asset.isConfidentialEvidence ||
        asset.privacyClassification !== 'Public' ||
        (asset.publicationStatus !== 'Published' && asset.publicationStatus !== 'Approved');

      let signedGrant = false;
      if (needsProtection) {
        const admin = await tryVerifyOptionalAdmin(req);
        const validSig = verifyMediaSignedUrl(assetId, variant, expParam, sigParam);
        if (!admin && !validSig) {
          await recordAccessLogRepo({
            assetId,
            actorUid: 'anonymous',
            accessType: 'denied',
            isSignedUrl: Boolean(sigParam),
            statusCode: 403,
          });
          return res.status(403).json({
            error: 'Valid signed delivery URL or Organization Admin authorization is required.',
          });
        }
        signedGrant = validSig;
      }

      const targetDeriv =
        variant === 'original' ? null : asset.derivatives.find((d) => d.variant === variant);
      const storageRef = targetDeriv?.storageRef || asset.storageRef;
      const mimeType = targetDeriv?.mimeType || asset.mimeType;

      const buf = readObjectBuffer(storageRef);
      if (!buf) {
        return res.status(404).json({ error: 'Media object bytes unavailable in storage.' });
      }

      await recordAccessLogRepo({
        assetId,
        actorUid: signedGrant ? 'signed-holder' : 'public-viewer',
        accessType: signedGrant ? 'signed_access' : 'stream',
        isSignedUrl: signedGrant,
        statusCode: 200,
      });

      res.setHeader('Content-Type', mimeType);
      res.setHeader(
        'Cache-Control',
        needsProtection ? 'private, no-store' : 'public, max-age=3600'
      );
      res.setHeader('Accept-Ranges', 'bytes');

      const rangeHeader = req.headers.range;
      if (rangeHeader && rangeHeader.startsWith('bytes=')) {
        const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
        const start = Math.max(0, Number.parseInt(startStr || '0', 10));
        const end = endStr ? Math.min(buf.length - 1, Number.parseInt(endStr, 10)) : buf.length - 1;
        if (start <= end && start < buf.length) {
          const chunk = buf.subarray(start, end + 1);
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${buf.length}`);
          res.setHeader('Content-Length', chunk.length);
          return res.send(chunk);
        }
      }

      res.setHeader('Content-Length', buf.length);
      return res.send(buf);
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to stream media asset.',
      });
    }
  });

  app.get('/api/v1/media/:id', async (req, res) => {
    try {
      const admin = await tryVerifyOptionalAdmin(req);
      const asset = await getMediaAssetByIdRepo(req.params.id, Boolean(admin));
      if (!asset) {
        return res.status(404).json({ error: 'Media asset not found or restricted.' });
      }
      return res.json({ ok: true, asset });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load media asset.',
      });
    }
  });

  // --- Stage 4: Editorial Verification & Moderation ---
  app.post('/api/v1/media/:id/review', requireOrgAdmin, async (req: AuthedReq, res) => {
    const body = req.body || {};
    const decision = String(body.decision || '') as MediaLifecycleStatus;
    const editorialClassification = String(
      body.editorialClassification || 'Community-submitted material'
    ) as EditorialClassification;
    const reason = String(body.reason || '').trim();

    if (!MEDIA_LIFECYCLE_STATUSES.includes(decision)) {
      return res.status(400).json({ error: 'Invalid lifecycle decision status.' });
    }
    if (!EDITORIAL_CLASSIFICATIONS.includes(editorialClassification)) {
      return res.status(400).json({ error: 'Invalid editorial classification label.' });
    }
    if (reason.length < 3) {
      return res.status(400).json({ error: 'Editorial audit reason is required.' });
    }

    try {
      const updated = await applyEditorialReviewRepo({
        assetId: req.params.id,
        reviewerUid: req.verifiedUser?.uid || 'admin',
        reviewerEmail: req.verifiedUser?.email || 'admin@org',
        decision,
        editorialClassification,
        verificationNotes: String(body.verificationNotes || reason).slice(0, 600),
        copyrightChecked: Boolean(body.copyrightChecked),
        consentChecked: Boolean(body.consentChecked),
        reason: reason.slice(0, 300),
      });
      if (!updated) {
        return res.status(404).json({ error: 'Media asset not found.' });
      }
      return res.json({ ok: true, asset: updated });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Editorial review failed.',
      });
    }
  });

  // --- Stage 5: Social & Multi-Channel Publishing ---
  app.post('/api/v1/media/:id/publish', requireOrgAdmin, async (req: AuthedReq, res) => {
    const body = req.body || {};
    const channelTarget = String(body.channelTarget || '') as MediaChannelTarget;
    if (!VALID_CHANNELS.has(channelTarget)) {
      return res.status(400).json({ error: 'Invalid target publishing channel.' });
    }

    const scheduledFor = body.scheduledFor ? new Date(String(body.scheduledFor)) : null;
    const caption = String(body.caption || '').trim().slice(0, 1000);
    const hashtags = Array.isArray(body.hashtags)
      ? body.hashtags.slice(0, 12).map((h: unknown) => String(h).trim()).filter(Boolean)
      : [];
    const attributionLink =
      body.attributionLink && isSafeExternalHttpUrl(String(body.attributionLink))
        ? String(body.attributionLink)
        : null;

    try {
      const outcome = await dispatchChannelPublication({
        assetId: req.params.id,
        channelTarget,
        caption,
        hashtags,
        attributionLink,
        scheduledFor,
      });

      const pub = await createMediaPublicationRepo({
        assetId: req.params.id,
        channelTarget,
        status: outcome.status,
        caption,
        hashtags,
        attributionLink,
        scheduledFor,
        publishedAt: outcome.publishedAt,
        externalPostId: outcome.externalPostId,
        externalPostUrl: outcome.externalPostUrl,
        errorMessage: outcome.errorMessage,
        createdByEmail: req.verifiedUser?.email || 'admin@org',
      });

      if (outcome.status === 'failed') {
        return res.status(422).json({
          ok: false,
          error: outcome.errorMessage || 'Channel publishing failed.',
          publication: pub,
        });
      }

      return res.status(201).json({ ok: true, publication: pub });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to queue publication.',
      });
    }
  });

  // --- Optional Advisory AI Media Intelligence ---
  app.post('/api/v1/media/:id/ai-analyze', requireOrgAdmin, async (req, res) => {
    try {
      const asset = await getMediaAssetByIdRepo(req.params.id, true);
      if (!asset) {
        return res.status(404).json({ error: 'Media asset not found.' });
      }
      if (asset.isConfidentialEvidence || asset.privacyClassification === 'Confidential') {
        return res.status(403).json({
          error: 'Confidential survivor evidence is strictly blocked from AI analysis.',
        });
      }

      const advisory = await analyzeMediaAssetWithGemini({
        assetId: asset.id,
        title: asset.title,
        description: asset.description,
        mediaType: asset.mediaType,
        editorialClassification: asset.editorialClassification,
        isConfidentialEvidence: asset.isConfidentialEvidence,
        transcriptText: asset.transcript?.fullText,
      });

      await saveAiAdvisoryRepo({
        assetId: asset.id,
        aiSummary: advisory.summary,
        aiSuggestedTopics: advisory.suggestedTopics,
        languageCode: advisory.languageCode,
        aiSensitivityFlag: advisory.sensitivityFlag,
        aiRiskFlag: advisory.riskFlag,
      });

      return res.json({ ok: true, advisory });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI media analysis failed.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 400;
      return res.status(status).json({ error: message });
    }
  });

  // --- Authorised Meta, TikTok, X & LinkedIn OAuth Connector Endpoints ---
  app.get('/api/v1/oauth/:provider/status', async (req, res) => {
    const providerParam = String(req.params.provider || '').toLowerCase();
    const {
      getAllSocialOAuthStatuses,
      META_AUTH_ARCHITECTURES,
    } = await import('../services/media/connectorService.ts');

    const all = await getAllSocialOAuthStatuses();
    if (providerParam === 'all') {
      return res.json({ ok: true, providers: all, metaArchitectures: META_AUTH_ARCHITECTURES });
    }

    if (
      providerParam !== 'meta' &&
      providerParam !== 'tiktok' &&
      providerParam !== 'x' &&
      providerParam !== 'linkedin'
    ) {
      return res.status(404).json({ error: 'Unsupported OAuth provider.' });
    }

    const summary = all.find((p) => p.provider === providerParam)!;
    if (providerParam === 'meta') {
      const [ig, fb] = await Promise.all([
        getConnectorByProviderRepo('instagram'),
        getConnectorByProviderRepo('facebook'),
      ]);
      return res.json({
        ok: true,
        ...summary,
        connectors: [ig, fb].filter(Boolean).map((c) => ({
          id: c!.id,
          provider: c!.provider,
          status: c!.status,
          accountHandle: c!.accountHandle,
          tokenHealth: c!.tokenHealth,
          tokenExpiresAt: c!.tokenExpiresAt,
          grantedScopes: c!.grantedScopes,
        })),
      });
    }

    if (providerParam === 'tiktok') {
      const tk = await getConnectorByProviderRepo('tiktok');
      return res.json({
        ok: true,
        ...summary,
        connectors: tk
          ? [
              {
                id: tk.id,
                provider: tk.provider,
                status: tk.status,
                accountHandle: tk.accountHandle,
                tokenHealth: tk.tokenHealth,
                tokenExpiresAt: tk.tokenExpiresAt,
                grantedScopes: tk.grantedScopes,
              },
            ]
          : [],
      });
    }

    return res.json({
      ok: true,
      ...summary,
      connectors: summary.connected
        ? [
            {
              id: `conn-${summary.provider}`,
              provider: summary.provider,
              status: 'connected',
              accountHandle: summary.accountHandle,
              tokenHealth: summary.tokenHealth,
              tokenExpiresAt: summary.tokenExpiresAt,
              grantedScopes: summary.grantedScopes,
            },
          ]
        : [],
    });
  });

  app.get('/api/v1/oauth/:provider/url', requireOrgAdmin, async (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (
      provider !== 'meta' &&
      provider !== 'tiktok' &&
      provider !== 'x' &&
      provider !== 'linkedin'
    ) {
      return res.status(404).json({ error: 'Unsupported OAuth social provider.' });
    }

    const {
      OAUTH_STATE_COOKIE_NAME,
      createBrowserBoundOAuthState,
    } = await import('../services/social/oauthHelpers.ts');

    const rawMetaPath = String(req.query.metaAuthPath || 'unified_system_user');
    const metaAuthPath =
      rawMetaPath === 'instagram_login' ||
      rawMetaPath === 'facebook_login' ||
      rawMetaPath === 'unified_system_user'
        ? rawMetaPath
        : 'unified_system_user';

    const usePkce = provider === 'x' || provider === 'tiktok';
    const { state, nonce, codeChallenge } = createBrowserBoundOAuthState(provider, {
      usePkce,
      metaAuthPath: provider === 'meta' ? metaAuthPath : undefined,
    });

    res.cookie(OAUTH_STATE_COOKIE_NAME, nonce, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth',
      maxAge: 10 * 60 * 1000,
    });

    const authInfo = buildExternalProviderAuthUrl(provider, state, {
      codeChallenge,
      metaAuthPath: provider === 'meta' ? metaAuthPath : undefined,
    });

    return res.json({
      ok: true,
      provider,
      configured: authInfo.configured,
      callbackUrl: authInfo.callbackUrl,
      url: authInfo.url,
      pkceEnabled: usePkce,
      metaAuthPath: provider === 'meta' ? metaAuthPath : undefined,
    });
  });

  app.get(['/auth/:provider/callback', '/auth/:provider/callback/'], async (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (
      provider !== 'meta' &&
      provider !== 'tiktok' &&
      provider !== 'x' &&
      provider !== 'linkedin'
    ) {
      return res.status(404).type('text/plain').send('Unknown OAuth provider.');
    }

    const {
      OAUTH_STATE_COOKIE_NAME,
      consumeBrowserBoundOAuthState,
      renderSocialOAuthCallbackHtml,
    } = await import('../services/social/oauthHelpers.ts');

    const stateNonce = req.cookies?.[OAUTH_STATE_COOKIE_NAME] as string | undefined;
    const incomingState = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const errorDesc =
      typeof req.query['error_description'] === 'string'
        ? req.query['error_description']
        : typeof req.query['error'] === 'string'
          ? req.query['error']
          : undefined;

    res.clearCookie(OAUTH_STATE_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth',
    });

    const stateCheck = consumeBrowserBoundOAuthState(provider, incomingState, stateNonce);
    if (errorDesc || !code || !stateCheck.valid) {
      return res
        .status(400)
        .type('html')
        .send(
          renderSocialOAuthCallbackHtml(
            provider,
            false,
            errorDesc || 'Invalid OAuth CSRF state or missing authorization code'
          )
        );
    }

    try {
      const result = await exchangeExternalOAuthCode(provider, code, {
        codeVerifier: stateCheck.codeVerifier,
        metaAuthPath: stateCheck.metaAuthPath,
      });
      return res
        .status(200)
        .type('html')
        .send(renderSocialOAuthCallbackHtml(provider, true, result.accountHandle));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Token exchange failed.';
      // Never return 502/503/504 from callback
      return res
        .status(500)
        .type('html')
        .send(renderSocialOAuthCallbackHtml(provider, false, msg));
    }
  });

  app.post('/api/v1/oauth/:provider/disconnect', requireOrgAdmin, async (req, res) => {
    const { isAllowedRequestOrigin } = await import('../services/social/oauthHelpers.ts');
    if (!isAllowedRequestOrigin(req.headers.origin) && !isOriginTrusted(req)) {
      return res.status(403).json({ error: 'Untrusted request origin.' });
    }
    const provider = String(req.params.provider || '').toLowerCase();
    if (
      provider !== 'meta' &&
      provider !== 'tiktok' &&
      provider !== 'x' &&
      provider !== 'linkedin'
    ) {
      return res.status(404).json({ error: 'Unsupported provider.' });
    }
    const { disconnectExternalOAuthProvider } = await import('../services/media/connectorService.ts');
    await disconnectExternalOAuthProvider(provider);
    return res.json({ ok: true, provider, status: 'not_connected' });
  });
}
