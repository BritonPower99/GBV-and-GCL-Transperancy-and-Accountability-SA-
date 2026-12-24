import crypto from 'node:crypto';
import { desc, eq, like } from 'drizzle-orm';
import { db, hasSqlConfig } from './index.ts';
import {
  mediaAccessLogs,
  mediaAssets,
  mediaAttributions,
  mediaCaptions,
  mediaCategories,
  mediaConnectors,
  mediaDerivatives,
  mediaIngestionJobs,
  mediaLicenses,
  mediaMetadata,
  mediaModerationEvents,
  mediaProcessingErrors,
  mediaPublications,
  mediaReviews,
  mediaSources,
  mediaSyncLogs,
  mediaTags,
  mediaTranscripts,
  users,
} from './schema.ts';
import type {
  EditorialClassification,
  MediaAnalyticsSummary,
  MediaAssetFull,
  MediaCaptionCue,
  MediaChannelTarget,
  MediaConnectorSummary,
  MediaDerivativeRecord,
  MediaIngestionJobRecord,
  MediaLifecycleStatus,
  MediaModerationEventRecord,
  MediaProcessingErrorRecord,
  MediaPublicationRecord,
  MediaReviewRecord,
  MediaSourceRecord,
  MediaSyncLogRecord,
  MediaTranscriptSegment,
  SourceCategory,
} from '../types/media.ts';
import {
  buildCdnDeliveryUrl,
  buildMediaSignedUrl,
  buildResponsivePreviewSvg,
  generateProcessingDerivatives,
  writeObjectBytes,
} from '../services/media/storageService.ts';
import { computeSha256Hex } from '../services/media/dedupService.ts';

let seededPromise: Promise<void> | null = null;

function createSeedWavBuffer(seconds = 8, freqHz = 440): Buffer {
  const sampleRate = 8000;
  const numSamples = sampleRate * seconds;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    const amp = Math.sin(2 * Math.PI * freqHz * t) * Math.sin(Math.PI * (t / seconds)) * 0.25;
    buf.writeInt16LE(Math.round(amp * 32767), 44 + i * 2);
  }
  return buf;
}

function createSeedPngBuffer(): Buffer {
  // Minimal valid 1x1 PNG bytes (guaranteed valid magic signature + IHDR dimensions)
  return Buffer.from(
    '89504e470d0a1a0a0000000d49484452000003c00000021c0802000000' +
      '00000000' +
      '0000000c49444154789c6360000000020001e221bc330000000049454e44ae426082',
    'hex'
  );
}

function createSeedMp4HeaderBuffer(): Buffer {
  // Valid ftyp isom header + synthetic bitstream envelope for streaming demo fallback
  const header = Buffer.from(
    '00000018667479706d703432000000006d70343269736f6d000000086d646174',
    'hex'
  );
  const body = Buffer.alloc(16 * 1024, 0x1a);
  return Buffer.concat([header, body]);
}

function wrapDbError(action: string, error: unknown): never {
  console.error(`[mediaRepository] ${action} failed:`, error);
  throw new Error(`Unable to complete media repository operation: ${action}`, { cause: error });
}

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  if (!hasSqlConfig()) return { uid, email, displayName: displayName || null };
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing[0]) {
      return existing[0];
    }
    const inserted = await db
      .insert(users)
      .values({ uid, email, displayName: displayName || null })
      .returning();
    return inserted[0];
  } catch (error) {
    wrapDbError('getOrCreateUser', error);
  }
}

export async function ensureMediaSeeded(): Promise<void> {
  if (!hasSqlConfig()) return;
  if (seededPromise) return seededPromise;
  seededPromise = (async () => {
    try {
      const existingSources = await db.select({ id: mediaSources.id }).from(mediaSources).limit(1);
      if (existingSources.length > 0) {
        // Make sure local preview media derivatives exist on disk after container restart
        await ensureSeedObjectsOnDisk();
        return;
      }

      const now = new Date();
      const nextHour = new Date(now.getTime() + 3600 * 1000);

      await db.insert(mediaCategories).values([
        { id: 'cat-public-oversight', slug: 'public-oversight', name: 'Public Oversight', description: 'Government accountability, audit findings, and civic hearings.' },
        { id: 'cat-gbv-support', slug: 'gbv-support', name: 'GBV Support & Advocacy', description: 'Survivor protection briefings, support hotlines, and legal clinics.' },
        { id: 'cat-legal-briefings', slug: 'legal-briefings', name: 'Legal Briefings', description: 'Domestic Violence Act, POPIA, PAIA, and PRECCA explainers.' },
        { id: 'cat-community-media', slug: 'community-media', name: 'Community Media', description: 'Verified community marches, town halls, and documentary stills.' },
        { id: 'cat-audio-podcasts', slug: 'audio-podcasts', name: 'Audio & Podcasts', description: 'Voice briefings, radio roundtables, and legal clinic audio.' },
        { id: 'cat-confidential-evidence', slug: 'confidential-evidence', name: 'Restricted Evidence Vault', description: 'Confidential survivor and whistleblower submissions isolated from public feeds.' },
      ]).onConflictDoNothing();

      const seedSources: Array<typeof mediaSources.$inferInsert> = [
        {
          id: 'src-powerdev-member',
          name: 'POWERDEV Member Dispatch Desk',
          provider: 'POWERDEV Internal',
          sourceCategory: 'POWERDEV Member Upload',
          officialWebsite: 'https://powerdevintegrations.org',
          apiEndpoint: '/api/v1/media/uploads',
          authMethod: 'Firebase Bearer JWT',
          connectionStatus: 'active',
          permissionsScopes: ['media:upload', 'media:read'],
          lastSyncAt: now,
          nextSyncAt: nextHour,
          rateLimitMaxPerHour: 120,
          rateLimitRemaining: 118,
          reliabilityStatus: 'Verified Partner',
          editorialReviewStatus: 'Pre-Screened',
          termsUrl: 'https://powerdevintegrations.org/terms',
          attributionRequirements: 'Attribution to POWERDEV Member Contributor & Platform Charter.',
          redistributionAllowed: true,
        },
        {
          id: 'src-editorial-desk',
          name: 'POWERDEV Investigative & Editorial Desk',
          provider: 'POWERDEV Editorial',
          sourceCategory: 'Editorial & Journalist Upload',
          officialWebsite: 'https://powerdevintegrations.org/editorial',
          apiEndpoint: '/api/v1/media/uploads',
          authMethod: 'Organization Admin RBAC',
          connectionStatus: 'active',
          permissionsScopes: ['media:upload', 'media:publish', 'media:review'],
          lastSyncAt: now,
          nextSyncAt: nextHour,
          rateLimitMaxPerHour: 240,
          rateLimitRemaining: 239,
          reliabilityStatus: 'Verified Editorial',
          editorialReviewStatus: 'Verified',
          termsUrl: 'https://powerdevintegrations.org/editorial-charter',
          attributionRequirements: 'Credit POWERDEV Editorial Desk & Named Investigative Reporter.',
          redistributionAllowed: true,
        },
        {
          id: 'src-community-upload',
          name: 'SA Community Witness Submissions',
          provider: 'Community Intake',
          sourceCategory: 'Community Submission',
          officialWebsite: 'https://powerdevintegrations.org/community',
          apiEndpoint: '/api/v1/media/uploads',
          authMethod: 'Signed Consent Upload',
          connectionStatus: 'active',
          permissionsScopes: ['media:upload'],
          lastSyncAt: now,
          nextSyncAt: nextHour,
          rateLimitMaxPerHour: 80,
          rateLimitRemaining: 77,
          reliabilityStatus: 'Editorial Review Required',
          editorialReviewStatus: 'Pending Verification',
          termsUrl: 'https://powerdevintegrations.org/popia',
          attributionRequirements: 'Display contributor handle or Anonymous Protected Contributor.',
          redistributionAllowed: false,
        },
        {
          id: 'src-rss-dailymaverick',
          name: 'Daily Maverick Public Accountability RSS',
          provider: 'RSS / Atom Syndication',
          sourceCategory: 'RSS & Atom Feed',
          officialWebsite: 'https://www.dailymaverick.co.za',
          apiEndpoint: 'https://www.dailymaverick.co.za/dmrss/',
          authMethod: 'Public Feed Attribution',
          connectionStatus: 'configured',
          permissionsScopes: ['feed:read'],
          lastSyncAt: new Date(now.getTime() - 1800 * 1000),
          nextSyncAt: nextHour,
          rateLimitMaxPerHour: 30,
          rateLimitRemaining: 29,
          reliabilityStatus: 'Trusted Public-Interest Feed',
          editorialReviewStatus: 'Editorial Review Required',
          termsUrl: 'https://www.dailymaverick.co.za/terms-and-conditions/',
          attributionRequirements: 'Mandatory linkback & credit to Daily Maverick.',
          redistributionAllowed: false,
        },
        {
          id: 'src-news-api-sabc',
          name: 'SABC & Public-Interest Civic Wire',
          provider: 'Public-Interest News API',
          sourceCategory: 'Public-Interest News API',
          officialWebsite: 'https://www.sabcnews.com',
          apiEndpoint: 'https://www.sabcnews.com/sabcnews/feed/',
          authMethod: 'API Key / Public Syndication',
          connectionStatus: 'configured',
          permissionsScopes: ['news:read'],
          lastSyncAt: new Date(now.getTime() - 2400 * 1000),
          nextSyncAt: nextHour,
          rateLimitMaxPerHour: 60,
          rateLimitRemaining: 58,
          reliabilityStatus: 'Verified Broadcaster',
          editorialReviewStatus: 'Editorial Review Required',
          termsUrl: 'https://www.sabcnews.com/sabcnews/terms/',
          attributionRequirements: 'Credit SABC News & original broadcast timestamp.',
          redistributionAllowed: false,
        },
        {
          id: 'src-meta-instagram',
          name: 'Instagram Professional Account Connector',
          provider: 'Meta Graph API',
          sourceCategory: 'Meta Instagram API',
          officialWebsite: 'https://developers.facebook.com/docs/instagram-api',
          apiEndpoint: 'https://graph.facebook.com/v20.0/me/media',
          authMethod: 'OAuth 2.0 (Meta)',
          connectionStatus: 'not_connected',
          permissionsScopes: ['instagram_basic', 'instagram_content_publish', 'pages_show_list'],
          lastSyncAt: null,
          nextSyncAt: null,
          rateLimitMaxPerHour: 200,
          rateLimitRemaining: 200,
          reliabilityStatus: 'Authorised Account Required',
          editorialReviewStatus: 'Editorial Review Required',
          termsUrl: 'https://developers.facebook.com/terms/',
          attributionRequirements: 'Preserve original creator @handle and Instagram permalink.',
          redistributionAllowed: false,
        },
        {
          id: 'src-tiktok-api',
          name: 'TikTok Creator & Publishing Connector',
          provider: 'TikTok API v2',
          sourceCategory: 'TikTok API',
          officialWebsite: 'https://developers.tiktok.com',
          apiEndpoint: 'https://open.tiktokapis.com/v2/video/list/',
          authMethod: 'OAuth 2.0 (TikTok)',
          connectionStatus: 'not_connected',
          permissionsScopes: ['user.info.basic', 'video.list', 'video.publish'],
          lastSyncAt: null,
          nextSyncAt: null,
          rateLimitMaxPerHour: 100,
          rateLimitRemaining: 100,
          reliabilityStatus: 'Authorised Account Required',
          editorialReviewStatus: 'Editorial Review Required',
          termsUrl: 'https://www.tiktok.com/legal/page/global/terms-of-service/en',
          attributionRequirements: 'Preserve TikTok creator attribution and embed guidelines.',
          redistributionAllowed: false,
        },
        {
          id: 'src-meta-facebook',
          name: 'Facebook Civic Pages Graph Connector',
          provider: 'Meta Graph API',
          sourceCategory: 'Facebook Graph API',
          officialWebsite: 'https://developers.facebook.com/docs/graph-api',
          apiEndpoint: 'https://graph.facebook.com/v20.0/me/feed',
          authMethod: 'OAuth 2.0 (Meta)',
          connectionStatus: 'not_connected',
          permissionsScopes: ['pages_read_engagement', 'pages_manage_posts'],
          lastSyncAt: null,
          nextSyncAt: null,
          rateLimitMaxPerHour: 200,
          rateLimitRemaining: 200,
          reliabilityStatus: 'Authorised Page Required',
          editorialReviewStatus: 'Editorial Review Required',
          termsUrl: 'https://developers.facebook.com/terms/',
          attributionRequirements: 'Credit publishing Page & preserve canonical link.',
          redistributionAllowed: false,
        },
        {
          id: 'src-gov-gazette',
          name: 'SA Government Gazette & SIU Bulletins',
          provider: 'ZA Gov Publications',
          sourceCategory: 'Government & Public Institution',
          officialWebsite: 'https://www.gov.za',
          apiEndpoint: 'https://www.gov.za/rss.xml',
          authMethod: 'Official Open Publication',
          connectionStatus: 'configured',
          permissionsScopes: ['public_record:read'],
          lastSyncAt: new Date(now.getTime() - 3200 * 1000),
          nextSyncAt: nextHour,
          rateLimitMaxPerHour: 60,
          rateLimitRemaining: 60,
          reliabilityStatus: 'Official Institution',
          editorialReviewStatus: 'Verified Official',
          termsUrl: 'https://www.gov.za/about-government/terms-and-conditions',
          attributionRequirements: 'Cite Gazette No. / Department & Official Publication Date.',
          redistributionAllowed: true,
        },
        {
          id: 'src-ngo-sonke',
          name: 'Civil Society & GBV Coalition Media Wire',
          provider: 'NGO Media Exchange',
          sourceCategory: 'NGO, NPO & Civil Society',
          officialWebsite: 'https://genderjustice.org.za',
          apiEndpoint: 'https://genderjustice.org.za/feed/',
          authMethod: 'Approved Partner Feed',
          connectionStatus: 'configured',
          permissionsScopes: ['partner_media:read'],
          lastSyncAt: new Date(now.getTime() - 1200 * 1000),
          nextSyncAt: nextHour,
          rateLimitMaxPerHour: 60,
          rateLimitRemaining: 59,
          reliabilityStatus: 'Approved Civil Society',
          editorialReviewStatus: 'Pre-Screened',
          termsUrl: 'https://genderjustice.org.za/privacy-policy/',
          attributionRequirements: 'Credit coalition partner organization & campaign license.',
          redistributionAllowed: true,
        },
      ];
      await db.insert(mediaSources).values(seedSources).onConflictDoNothing();

      await db.insert(mediaConnectors).values([
        {
          id: 'conn-meta-instagram',
          sourceId: 'src-meta-instagram',
          provider: 'instagram',
          status: 'not_connected',
          tokenHealth: 'unconfigured',
          grantedScopes: [],
        },
        {
          id: 'conn-tiktok',
          sourceId: 'src-tiktok-api',
          provider: 'tiktok',
          status: 'not_connected',
          tokenHealth: 'unconfigured',
          grantedScopes: [],
        },
        {
          id: 'conn-meta-facebook',
          sourceId: 'src-meta-facebook',
          provider: 'facebook',
          status: 'not_connected',
          tokenHealth: 'unconfigured',
          grantedScopes: [],
        },
      ]).onConflictDoNothing();

      await seedMediaCatalog(now);
    } catch (error) {
      seededPromise = null;
      console.error('[mediaRepository] ensureMediaSeeded failed:', error);
    }
  })();
  return seededPromise;
}

async function ensureSeedObjectsOnDisk(): Promise<void> {
  const pngBuf = createSeedPngBuffer();
  const mp4Buf = createSeedMp4HeaderBuffer();
  const wavBrief = createSeedWavBuffer(12, 392);
  const wavPodcast = createSeedWavBuffer(16, 330);

  const items = [
    { id: 'med-img-01', title: 'Pretoria High Court Civic Watch', sub: 'GALLERY · VERIFIED', type: 'image' as const, mime: 'image/png', buf: pngBuf },
    { id: 'med-img-02', title: 'National GBV Solidarity March', sub: 'GALLERY · COMMUNITY', type: 'image' as const, mime: 'image/png', buf: pngBuf },
    { id: 'med-reel-01', title: 'Know Your Rights: Domestic Violence Amendment Act', sub: '9:16 VERTICAL REEL', type: 'video' as const, mime: 'video/mp4', buf: mp4Buf },
    { id: 'med-reel-02', title: 'SIU Municipal Tender Red-Flag Audit Briefing', sub: '9:16 VERTICAL REEL', type: 'video' as const, mime: 'video/mp4', buf: mp4Buf },
    { id: 'med-aud-01', title: 'Legal Clinic Podcast: Obtaining a Protection Order', sub: 'AUDIO BRIEFING · 128KBPS', type: 'audio' as const, mime: 'audio/wav', buf: wavBrief },
    { id: 'med-aud-02', title: 'Protected Disclosures Act Explainer (Audio)', sub: 'CIVIC PODCAST · 128KBPS', type: 'audio' as const, mime: 'audio/wav', buf: wavPodcast },
  ];

  for (const item of items) {
    const origObj = writeObjectBytes('originals', `${item.id}_seed.bin`, item.buf);
    if (item.type === 'image') {
      const svg480 = buildResponsivePreviewSvg(item.title, item.sub, 480, 300);
      const svg960 = buildResponsivePreviewSvg(item.title, item.sub, 960, 600);
      writeObjectBytes('derivatives', `${item.id}_thumb.svg`, svg480);
      writeObjectBytes('derivatives', `${item.id}_w480.bin`, svg480);
      writeObjectBytes('derivatives', `${item.id}_w960.bin`, svg960);
    } else {
      generateProcessingDerivatives({
        assetId: item.id,
        title: item.title,
        mediaType: item.type,
        originalRef: origObj.storageRef,
        originalMime: item.mime,
        originalSize: origObj.sizeBytes,
        width: item.type === 'video' ? 1080 : null,
        height: item.type === 'video' ? 1920 : null,
        durationSec: item.type === 'video' ? 28 : 16,
        signedRequired: false,
        cacheEpoch: 1,
        sourceBuffer: item.buf,
      });
    }
  }
}

async function seedMediaCatalog(now: Date): Promise<void> {
  const pngBuf = createSeedPngBuffer();
  const mp4Buf = createSeedMp4HeaderBuffer();
  const wavBrief = createSeedWavBuffer(12, 392);
  const wavPodcast = createSeedWavBuffer(16, 330);

  await ensureSeedObjectsOnDisk();

  const assetsToInsert: Array<typeof mediaAssets.$inferInsert> = [
    {
      id: 'med-img-01',
      sourceId: 'src-editorial-desk',
      uploaderName: 'POWERDEV Editorial Desk',
      categorySlug: 'public-oversight',
      title: 'Pretoria High Court Municipal Procurement Hearing',
      description: 'Official photographic record from the open Gauteng municipal procurement review hearing, verified against court docket disclosures.',
      mediaType: 'image',
      storageRef: 'originals/med-img-01_seed.bin',
      originalFilename: 'pretoria_hearing_01.png',
      mimeType: 'image/svg+xml',
      fileSize: 28400,
      width: 960,
      height: 600,
      contentHash: computeSha256Hex(Buffer.from('seed-med-img-01')),
      canonicalUrl: 'https://powerdevintegrations.org/media/med-img-01',
      perceptualFingerprint: 'pf-a011-medimg01',
      processingStatus: 'Published',
      publicationStatus: 'Published',
      moderationState: 'Approved',
      editorialClassification: 'Independently verified reporting',
      privacyClassification: 'Public',
      isConfidentialEvidence: false,
      signedUrlRequired: false,
      cdnUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-img-01?variant=responsive_960', 1),
      cacheEpoch: 1,
      viewCount: 1420,
      engagementCount: 318,
      ingestedAt: new Date(now.getTime() - 86400 * 1000),
    },
    {
      id: 'med-img-02',
      sourceId: 'src-ngo-sonke',
      uploaderName: 'Civil Society GBV Coalition',
      categorySlug: 'gbv-support',
      title: 'National GBV Solidarity & Safe Shelters Walk',
      description: 'Authorized civil-society coalition gallery documenting community demand for expanded Thuthuzela Care Centres across South Africa.',
      mediaType: 'image',
      storageRef: 'originals/med-img-02_seed.bin',
      originalFilename: 'gbv_solidarity_walk.png',
      mimeType: 'image/svg+xml',
      fileSize: 24100,
      width: 960,
      height: 600,
      contentHash: computeSha256Hex(Buffer.from('seed-med-img-02')),
      canonicalUrl: 'https://powerdevintegrations.org/media/med-img-02',
      perceptualFingerprint: 'pf-b022-medimg02',
      processingStatus: 'Published',
      publicationStatus: 'Published',
      moderationState: 'Approved',
      editorialClassification: 'Community-submitted material',
      privacyClassification: 'Public',
      isConfidentialEvidence: false,
      signedUrlRequired: false,
      cdnUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-img-02?variant=responsive_960', 1),
      cacheEpoch: 1,
      viewCount: 2150,
      engagementCount: 542,
      ingestedAt: new Date(now.getTime() - 72000 * 1000),
    },
    {
      id: 'med-reel-01',
      sourceId: 'src-gov-gazette',
      uploaderName: 'Legal Literacy Unit',
      categorySlug: 'legal-briefings',
      title: 'Know Your Rights: Domestic Violence Amendment Act Protection Orders',
      description: 'Vertical 9:16 explainer detailing emergency interim protection order filing steps, electronic service, and SAPS Victim-Friendly Rooms.',
      mediaType: 'video',
      storageRef: 'originals/med-reel-01_seed.bin',
      originalFilename: 'dva_protection_orders_9x16.mp4',
      mimeType: 'video/mp4',
      fileSize: mp4Buf.length,
      durationSec: 28,
      width: 1080,
      height: 1920,
      contentHash: computeSha256Hex(Buffer.from('seed-med-reel-01')),
      canonicalUrl: 'https://powerdevintegrations.org/reels/med-reel-01',
      perceptualFingerprint: 'pf-c033-reel01',
      processingStatus: 'Published',
      publicationStatus: 'Published',
      moderationState: 'Approved',
      editorialClassification: 'Officially published information',
      privacyClassification: 'Public',
      isConfidentialEvidence: false,
      signedUrlRequired: false,
      cdnUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-reel-01?variant=original', 1),
      cacheEpoch: 1,
      viewCount: 4820,
      engagementCount: 912,
      ingestedAt: new Date(now.getTime() - 54000 * 1000),
    },
    {
      id: 'med-reel-02',
      sourceId: 'src-rss-dailymaverick',
      uploaderName: 'Municipal Oversight Wire',
      categorySlug: 'public-oversight',
      title: 'SIU Tender Red Flags: How Citizens Audit Local Infrastructure Contracts',
      description: 'Vertical 9:16 civic briefing explaining PAIA tender requests, conflict-of-interest checks, and municipal audit escalation.',
      mediaType: 'video',
      storageRef: 'originals/med-reel-02_seed.bin',
      originalFilename: 'siu_audit_explainer_9x16.mp4',
      mimeType: 'video/mp4',
      fileSize: mp4Buf.length,
      durationSec: 32,
      width: 1080,
      height: 1920,
      contentHash: computeSha256Hex(Buffer.from('seed-med-reel-02')),
      canonicalUrl: 'https://powerdevintegrations.org/reels/med-reel-02',
      perceptualFingerprint: 'pf-d044-reel02',
      processingStatus: 'Published',
      publicationStatus: 'Published',
      moderationState: 'Approved',
      editorialClassification: 'Independently verified reporting',
      privacyClassification: 'Public',
      isConfidentialEvidence: false,
      signedUrlRequired: false,
      cdnUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-reel-02?variant=original', 1),
      cacheEpoch: 1,
      viewCount: 3310,
      engagementCount: 644,
      ingestedAt: new Date(now.getTime() - 36000 * 1000),
    },
    {
      id: 'med-aud-01',
      sourceId: 'src-powerdev-member',
      uploaderName: 'POWERDEV Survivor Clinic',
      categorySlug: 'audio-podcasts',
      title: 'Audio Briefing: J88 Medical Evidence & SAPS Victim-Friendly Rooms',
      description: 'Accessible voice guide walking survivors and community paralegals through evidence preservation and shelter referrals.',
      mediaType: 'audio',
      storageRef: 'originals/med-aud-01_seed.bin',
      originalFilename: 'j88_saps_clinic_guide.wav',
      mimeType: 'audio/wav',
      fileSize: wavBrief.length,
      durationSec: 12,
      contentHash: computeSha256Hex(wavBrief),
      canonicalUrl: 'https://powerdevintegrations.org/audio/med-aud-01',
      perceptualFingerprint: 'pf-e055-aud01',
      processingStatus: 'Published',
      publicationStatus: 'Published',
      moderationState: 'Approved',
      editorialClassification: 'Editorial opinion',
      privacyClassification: 'Public',
      isConfidentialEvidence: false,
      signedUrlRequired: false,
      cdnUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-aud-01?variant=original', 1),
      cacheEpoch: 1,
      viewCount: 1180,
      engagementCount: 204,
      ingestedAt: new Date(now.getTime() - 28800 * 1000),
    },
    {
      id: 'med-aud-02',
      sourceId: 'src-editorial-desk',
      uploaderName: 'Transparency Legal Desk',
      categorySlug: 'audio-podcasts',
      title: 'Whistleblower Protections Under PRECCA & Protected Disclosures Act',
      description: 'Recorded roundtable with legal researchers covering encrypted zero-knowledge reporting and statutory anti-retaliation safeguards.',
      mediaType: 'audio',
      storageRef: 'originals/med-aud-02_seed.bin',
      originalFilename: 'protected_disclosures_podcast.wav',
      mimeType: 'audio/wav',
      fileSize: wavPodcast.length,
      durationSec: 16,
      contentHash: computeSha256Hex(wavPodcast),
      canonicalUrl: 'https://powerdevintegrations.org/audio/med-aud-02',
      perceptualFingerprint: 'pf-f066-aud02',
      processingStatus: 'Published',
      publicationStatus: 'Published',
      moderationState: 'Approved',
      editorialClassification: 'Officially published information',
      privacyClassification: 'Public',
      isConfidentialEvidence: false,
      signedUrlRequired: false,
      cdnUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-aud-02?variant=original', 1),
      cacheEpoch: 1,
      viewCount: 940,
      engagementCount: 178,
      ingestedAt: new Date(now.getTime() - 18000 * 1000),
    },
    {
      id: 'med-rev-01',
      sourceId: 'src-community-upload',
      uploaderName: 'Eastern Cape Civic Monitor',
      categorySlug: 'community-media',
      title: 'Alleged Water Tanker Contract Irregularity Photo Packet (Awaiting Review)',
      description: 'Community-submitted photograph packet awaiting editorial verification, copyright check, and face-blur review before publication.',
      mediaType: 'image',
      storageRef: 'originals/med-img-01_seed.bin',
      originalFilename: 'ec_water_tanker_evidence.png',
      mimeType: 'image/png',
      fileSize: pngBuf.length,
      width: 960,
      height: 540,
      contentHash: computeSha256Hex(Buffer.from('seed-med-rev-01')),
      perceptualFingerprint: 'pf-1077-rev01',
      processingStatus: 'Awaiting review',
      publicationStatus: 'Awaiting review',
      moderationState: 'Awaiting review',
      editorialClassification: 'Allegations awaiting investigation',
      privacyClassification: 'Public',
      isConfidentialEvidence: false,
      signedUrlRequired: false,
      cacheEpoch: 1,
      viewCount: 0,
      engagementCount: 0,
      ingestedAt: new Date(now.getTime() - 3600 * 1000),
    },
    {
      id: 'med-conf-01',
      sourceId: 'src-community-upload',
      uploaderName: 'Protected Anonymous Witness',
      categorySlug: 'confidential-evidence',
      title: 'Confidential Survivor Intake Audio Recording [RESTRICTED VAULT]',
      description: 'Zero-knowledge protected survivor testimony preserved in confidential storage. Restricted strictly to authorized Organization Compliance Officers via expiring signed URLs.',
      mediaType: 'audio',
      storageRef: 'originals/med-aud-01_seed.bin',
      originalFilename: 'confidential_intake_vault.wav',
      mimeType: 'audio/wav',
      fileSize: wavBrief.length,
      durationSec: 12,
      contentHash: computeSha256Hex(Buffer.from('seed-med-conf-01')),
      perceptualFingerprint: 'pf-9999-conf01',
      processingStatus: 'Restricted',
      publicationStatus: 'Restricted',
      moderationState: 'Restricted',
      editorialClassification: 'Allegations awaiting investigation',
      privacyClassification: 'Confidential',
      retentionPolicy: 'POPIA Section 19 Restricted Legal Vault',
      isConfidentialEvidence: true,
      signedUrlRequired: true,
      cdnUrl: null,
      cacheEpoch: 1,
      viewCount: 1,
      engagementCount: 0,
      ingestedAt: new Date(now.getTime() - 1800 * 1000),
    },
  ];

  await db.insert(mediaAssets).values(assetsToInsert).onConflictDoNothing();

  // Insert Derivatives for seeded assets
  const derivativeRows: Array<typeof mediaDerivatives.$inferInsert> = [
    {
      id: 'drv-med-img-01-thumb',
      assetId: 'med-img-01',
      variant: 'thumbnail',
      storageRef: 'derivatives/med-img-01_thumb.svg',
      deliveryUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-img-01?variant=thumbnail', 1),
      mimeType: 'image/svg+xml',
      width: 480,
      height: 300,
      sizeBytes: 1200,
    },
    {
      id: 'drv-med-img-01-w480',
      assetId: 'med-img-01',
      variant: 'responsive_480',
      storageRef: 'derivatives/med-img-01_w480.bin',
      deliveryUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-img-01?variant=responsive_480', 1),
      mimeType: 'image/svg+xml',
      width: 480,
      height: 300,
      sizeBytes: 1200,
    },
    {
      id: 'drv-med-img-01-w960',
      assetId: 'med-img-01',
      variant: 'responsive_960',
      storageRef: 'derivatives/med-img-01_w960.bin',
      deliveryUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-img-01?variant=responsive_960', 1),
      mimeType: 'image/svg+xml',
      width: 960,
      height: 600,
      sizeBytes: 1500,
    },
    {
      id: 'drv-med-img-02-thumb',
      assetId: 'med-img-02',
      variant: 'thumbnail',
      storageRef: 'derivatives/med-img-02_thumb.svg',
      deliveryUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-img-02?variant=thumbnail', 1),
      mimeType: 'image/svg+xml',
      width: 480,
      height: 300,
      sizeBytes: 1200,
    },
    {
      id: 'drv-med-img-02-w960',
      assetId: 'med-img-02',
      variant: 'responsive_960',
      storageRef: 'derivatives/med-img-02_w960.bin',
      deliveryUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-img-02?variant=responsive_960', 1),
      mimeType: 'image/svg+xml',
      width: 960,
      height: 600,
      sizeBytes: 1500,
    },
    {
      id: 'drv-med-reel-01-thumb',
      assetId: 'med-reel-01',
      variant: 'thumbnail',
      storageRef: 'derivatives/med-reel-01_thumb.svg',
      deliveryUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-reel-01?variant=thumbnail', 1),
      mimeType: 'image/svg+xml',
      width: 480,
      height: 270,
      sizeBytes: 1200,
    },
    {
      id: 'drv-med-reel-01-hls',
      assetId: 'med-reel-01',
      variant: 'hls_master',
      storageRef: 'derivatives/med-reel-01_master.m3u8',
      deliveryUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-reel-01?variant=hls_master', 1),
      mimeType: 'application/vnd.apple.mpegurl',
      width: 720,
      height: 1280,
      bitrateKbps: 1800,
      sizeBytes: 420,
    },
    {
      id: 'drv-med-reel-02-thumb',
      assetId: 'med-reel-02',
      variant: 'thumbnail',
      storageRef: 'derivatives/med-reel-02_thumb.svg',
      deliveryUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-reel-02?variant=thumbnail', 1),
      mimeType: 'image/svg+xml',
      width: 480,
      height: 270,
      sizeBytes: 1200,
    },
    {
      id: 'drv-med-aud-01-wave',
      assetId: 'med-aud-01',
      variant: 'waveform',
      storageRef: 'derivatives/med-aud-01_waveform.json',
      deliveryUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-aud-01?variant=waveform', 1),
      mimeType: 'application/json',
      bitrateKbps: 128,
      sizeBytes: 380,
      waveformPeaks: [22, 48, 65, 84, 58, 92, 74, 42, 61, 88, 76, 52, 68, 91, 44, 38, 72, 85, 64, 49, 77, 94, 62, 45, 53, 81, 69, 41, 66, 89, 54, 46, 73, 82, 57, 36, 61, 79, 48, 30],
    },
    {
      id: 'drv-med-aud-02-wave',
      assetId: 'med-aud-02',
      variant: 'waveform',
      storageRef: 'derivatives/med-aud-02_waveform.json',
      deliveryUrl: buildCdnDeliveryUrl('/api/v1/media/stream/med-aud-02?variant=waveform', 1),
      mimeType: 'application/json',
      bitrateKbps: 128,
      sizeBytes: 380,
      waveformPeaks: [35, 62, 74, 51, 88, 95, 69, 44, 59, 78, 86, 63, 49, 72, 91, 56, 40, 67, 84, 71, 46, 61, 87, 73, 52, 65, 89, 58, 43, 76, 83, 60, 48, 70, 92, 64, 51, 68, 42, 28],
    },
  ];
  await db.insert(mediaDerivatives).values(derivativeRows).onConflictDoNothing();

  // Attributions & Licenses
  for (const a of assetsToInsert) {
    await db.insert(mediaAttributions).values({
      id: `attr-${a.id}`,
      assetId: a.id,
      creatorName: a.uploaderName || 'Contributor',
      organizationName: a.id === 'med-img-02' ? 'SA GBV Coalition' : 'POWERDEV Integrations',
      sourceUrl: a.canonicalUrl || null,
      attributionText: `Credit: ${a.uploaderName} · GBV & GCL Transparency Platform`,
      consentConfirmed: true,
      copyrightCleared: a.publicationStatus === 'Published',
    }).onConflictDoNothing();

    await db.insert(mediaLicenses).values({
      id: `lic-${a.id}`,
      assetId: a.id,
      licenseCode: a.isConfidentialEvidence ? 'RESTRICTED-VAULT' : 'CC-BY-4.0',
      licenseName: a.isConfidentialEvidence ? 'Confidential Evidence Protection (POPIA s19)' : 'Creative Commons Attribution 4.0',
      usageRights: a.isConfidentialEvidence
        ? 'Strictly non-public; compliance & legal review only.'
        : 'Permitted for civic education and public accountability with source credit.',
      downloadPermitted: !a.isConfidentialEvidence && a.publicationStatus === 'Published',
      redistributionPermitted: !a.isConfidentialEvidence && a.publicationStatus === 'Published',
    }).onConflictDoNothing();

    await db.insert(mediaMetadata).values({
      id: `meta-${a.id}`,
      assetId: a.id,
      languageCode: 'en-ZA',
      accessibilityAlt: `${a.title} (${a.editorialClassification})`,
      codecInfo: a.mimeType || null,
      aiSummary: a.isConfidentialEvidence
        ? null
        : `Advisory summary: Public-interest ${a.mediaType} resource categorized under ${a.editorialClassification}.`,
      aiSuggestedTopics: [a.categorySlug || 'civic-media', 'south-africa', 'accountability'],
      aiAdvisoryOnly: true,
      searchDocument: `${a.title} ${a.description} ${a.editorialClassification} ${a.categorySlug || ''}`.toLowerCase(),
    }).onConflictDoNothing();
  }

  // Transcripts & Captions for Reels & Audio
  await db.insert(mediaTranscripts).values([
    {
      id: 'tr-med-reel-01',
      assetId: 'med-reel-01',
      language: 'en-ZA',
      method: 'editorial',
      fullText: 'Under the Domestic Violence Amendment Act, applicants can submit interim protection orders online or at any Magistrates Court clerk.',
      segments: [
        { startSec: 0, endSec: 9, text: 'Under the Domestic Violence Amendment Act, interim protection orders can be filed online or in person.' },
        { startSec: 9, endSec: 19, text: 'SAPS Victim-Friendly Rooms must register complaints and safeguard survivor contact details under POPIA.' },
        { startSec: 19, endSec: 28, text: 'For immediate assistance call the National GBV Command Centre on 0800 428 428.' },
      ],
    },
    {
      id: 'tr-med-aud-01',
      assetId: 'med-aud-01',
      language: 'en-ZA',
      method: 'editorial',
      fullText: 'Welcome to the Survivor Legal Clinic briefing. Step one: preserve medical J88 documentation safely without exposing private metadata.',
      segments: [
        { startSec: 0, endSec: 4, text: 'Welcome to the POWERDEV Survivor Legal Clinic audio briefing.' },
        { startSec: 4, endSec: 8, text: 'Always ensure your J88 forensic medical form is recorded with an official case number.' },
        { startSec: 8, endSec: 12, text: 'Use our Zero-Knowledge Vault when storing confidential follow-up statements.' },
      ],
    },
    {
      id: 'tr-med-aud-02',
      assetId: 'med-aud-02',
      language: 'en-ZA',
      method: 'editorial',
      fullText: 'The Protected Disclosures Act shields public and private sector employees reporting procurement corruption.',
      segments: [
        { startSec: 0, endSec: 5, text: 'The Protected Disclosures Act safeguards whistleblowers reporting unlawful tender awards.' },
        { startSec: 5, endSec: 11, text: 'PAIA Section 50 requests allow civil society monitors to compel municipal contract schedules.' },
        { startSec: 11, endSec: 16, text: 'Never release unverified allegations without labeling their verification tier.' },
      ],
    },
  ]).onConflictDoNothing();

  await db.insert(mediaCaptions).values([
    {
      id: 'cap-med-reel-01',
      assetId: 'med-reel-01',
      language: 'en-ZA',
      format: 'vtt',
      cues: [
        { startSec: 0, endSec: 9, line: 'Domestic Violence Amendment Act: Emergency Interim Protection Orders' },
        { startSec: 9, endSec: 19, line: 'SAPS Victim-Friendly Rooms safeguard confidential survivor details' },
        { startSec: 19, endSec: 28, line: 'GBV Command Centre 0800 428 428 · Platform Line 066 377 7844' },
      ],
    },
    {
      id: 'cap-med-reel-02',
      assetId: 'med-reel-02',
      language: 'en-ZA',
      format: 'vtt',
      cues: [
        { startSec: 0, endSec: 10, line: 'Step 1: Inspect municipal tender award notices via PAIA disclosures' },
        { startSec: 10, endSec: 22, line: 'Step 2: Cross-check supplier registration against conflict-of-interest rules' },
        { startSec: 22, endSec: 32, line: 'Step 3: Escalate documented anomalies to SIU & Public Protector' },
      ],
    },
  ]).onConflictDoNothing();

  await db.insert(mediaTags).values([
    { id: 'tag-1', assetId: 'med-img-01', tag: 'MunicipalAudit' },
    { id: 'tag-2', assetId: 'med-img-01', tag: 'Gauteng' },
    { id: 'tag-3', assetId: 'med-img-02', tag: 'EndGBV' },
    { id: 'tag-4', assetId: 'med-reel-01', tag: 'ProtectionOrder' },
    { id: 'tag-5', assetId: 'med-reel-02', tag: 'SIU' },
    { id: 'tag-6', assetId: 'med-aud-01', tag: 'LegalClinic' },
  ]).onConflictDoNothing();

  await db.insert(mediaReviews).values([
    {
      id: 'rev-seed-01',
      assetId: 'med-img-01',
      reviewerUid: 'bootstrap-admin',
      reviewerEmail: 'powerdevintegrations@gmail.com',
      decision: 'Published',
      editorialClassification: 'Independently verified reporting',
      verificationNotes: 'Verified against Pretoria High Court open docket.',
      copyrightChecked: true,
      consentChecked: true,
      reason: 'Approved for public oversight gallery and news feed.',
    },
  ]).onConflictDoNothing();

  await db.insert(mediaModerationEvents).values([
    {
      id: 'mev-seed-01',
      assetId: 'med-img-01',
      actorEmail: 'powerdevintegrations@gmail.com',
      fromStatus: 'Awaiting review',
      toStatus: 'Published',
      eventType: 'EDITORIAL_PUBLISH',
      reason: 'Initial verified court hearing gallery dispatch.',
    },
    {
      id: 'mev-seed-02',
      assetId: 'med-conf-01',
      actorEmail: 'system-security-gate',
      fromStatus: 'Quarantined',
      toStatus: 'Restricted',
      eventType: 'CONFIDENTIAL_VAULT_ISOLATION',
      reason: 'Survivor intake classified Confidential; signed URL enforcement active.',
    },
  ]).onConflictDoNothing();

  await db.insert(mediaPublications).values([
    {
      id: 'pub-seed-01',
      assetId: 'med-img-01',
      channelTarget: 'image_gallery',
      status: 'published',
      caption: 'Pretoria High Court Municipal Procurement Hearing photographic record.',
      hashtags: ['#PublicOversight', '#GCLTransparency'],
      attributionLink: 'https://powerdevintegrations.org/media/med-img-01',
      publishedAt: now,
      externalPostId: 'internal-gallery-med-img-01',
      externalPostUrl: '/?view=media',
      createdByEmail: 'powerdevintegrations@gmail.com',
    },
    {
      id: 'pub-seed-02',
      assetId: 'med-reel-01',
      channelTarget: 'video_reel',
      status: 'published',
      caption: 'Know Your Rights under the Domestic Violence Amendment Act.',
      hashtags: ['#EndGBV', '#KnowYourRights'],
      attributionLink: 'https://powerdevintegrations.org/reels/med-reel-01',
      publishedAt: now,
      externalPostId: 'internal-reel-med-reel-01',
      externalPostUrl: '/?view=reels',
      createdByEmail: 'powerdevintegrations@gmail.com',
    },
  ]).onConflictDoNothing();

  await db.insert(mediaSyncLogs).values([
    {
      id: 'sync-seed-01',
      sourceId: 'src-gov-gazette',
      status: 'success',
      itemsDiscovered: 4,
      itemsIngested: 1,
      duplicatesSkipped: 3,
      rateLimitRemaining: 60,
      durationMs: 420,
    },
    {
      id: 'sync-seed-02',
      sourceId: 'src-rss-dailymaverick',
      status: 'success',
      itemsDiscovered: 6,
      itemsIngested: 1,
      duplicatesSkipped: 5,
      rateLimitRemaining: 29,
      durationMs: 685,
    },
  ]).onConflictDoNothing();

  await db.insert(mediaIngestionJobs).values([
    {
      id: 'job-seed-01',
      assetId: 'med-img-01',
      sourceId: 'src-editorial-desk',
      idempotencyKey: 'seed-job-01',
      ingestionChannel: 'editorial_upload',
      stage: 'Stage 5 — Distribution & Delivery',
      status: 'completed',
      attempts: 1,
      processingTimeMs: 312,
    },
    {
      id: 'job-seed-02',
      assetId: 'med-rev-01',
      sourceId: 'src-community-upload',
      idempotencyKey: 'seed-job-02',
      ingestionChannel: 'community_upload',
      stage: 'Stage 4 — Editorial Verification',
      status: 'awaiting_review',
      attempts: 1,
      processingTimeMs: 445,
    },
  ]).onConflictDoNothing();

  await db.insert(mediaAccessLogs).values([
    { id: 'acc-seed-01', assetId: 'med-img-01', actorUid: 'public', accessType: 'view', isSignedUrl: false, statusCode: 200 },
    { id: 'acc-seed-02', assetId: 'med-reel-01', actorUid: 'public', accessType: 'stream', isSignedUrl: false, statusCode: 200 },
    { id: 'acc-seed-03', assetId: 'med-conf-01', actorUid: 'compliance-officer', accessType: 'signed_access', isSignedUrl: true, statusCode: 200 },
  ]).onConflictDoNothing();
}

export async function listMediaSourcesRepo(): Promise<MediaSourceRecord[]> {
  if (!hasSqlConfig()) return [];
  try {
    await ensureMediaSeeded();
    const sources = await db.select().from(mediaSources);
    const connectors = await db.select().from(mediaConnectors);
    const connMap = new Map(connectors.map((c) => [c.sourceId, c]));

    return sources.map((s) => {
      const c = connMap.get(s.id);
      const oauthConfigured =
        s.provider === 'Meta Graph API'
          ? Boolean(process.env['META_CLIENT_ID'] && process.env['META_CLIENT_SECRET'])
          : s.provider === 'TikTok API v2'
            ? Boolean(process.env['TIKTOK_CLIENT_KEY'] && process.env['TIKTOK_CLIENT_SECRET'])
            : true;

      const connectorSummary: MediaConnectorSummary | null = c
        ? {
            id: c.id,
            sourceId: c.sourceId,
            provider: c.provider,
            accountHandle: c.accountHandle,
            status: (c.status as MediaConnectorSummary['status']) || 'not_connected',
            tokenExpiresAt: c.tokenExpiresAt ? c.tokenExpiresAt.toISOString() : null,
            tokenHealth: c.tokenHealth,
            grantedScopes: c.grantedScopes || [],
            rateLimitRemaining: c.rateLimitRemaining,
            rateLimitResetAt: c.rateLimitResetAt ? c.rateLimitResetAt.toISOString() : null,
            lastError: c.lastError,
            lastRefreshedAt: c.lastRefreshedAt ? c.lastRefreshedAt.toISOString() : null,
            oauthConfigured,
          }
        : null;

      return {
        id: s.id,
        name: s.name,
        provider: s.provider,
        sourceCategory: s.sourceCategory as SourceCategory,
        officialWebsite: s.officialWebsite,
        apiEndpoint: s.apiEndpoint,
        authMethod: s.authMethod,
        connectionStatus: s.connectionStatus,
        permissionsScopes: s.permissionsScopes || [],
        lastSyncAt: s.lastSyncAt ? s.lastSyncAt.toISOString() : null,
        nextSyncAt: s.nextSyncAt ? s.nextSyncAt.toISOString() : null,
        rateLimitMaxPerHour: s.rateLimitMaxPerHour,
        rateLimitRemaining: s.rateLimitRemaining,
        rateLimitResetAt: s.rateLimitResetAt ? s.rateLimitResetAt.toISOString() : null,
        reliabilityStatus: s.reliabilityStatus,
        editorialReviewStatus: s.editorialReviewStatus,
        termsUrl: s.termsUrl,
        attributionRequirements: s.attributionRequirements,
        redistributionAllowed: s.redistributionAllowed,
        enabled: s.enabled,
        connector: connectorSummary,
      };
    });
  } catch (error) {
    wrapDbError('listMediaSourcesRepo', error);
  }
}

export async function createMediaSourceRepo(input: {
  name: string;
  provider: string;
  sourceCategory: SourceCategory;
  officialWebsite: string;
  apiEndpoint: string;
  authMethod: string;
  termsUrl: string;
  attributionRequirements: string;
  rateLimitMaxPerHour: number;
  redistributionAllowed: boolean;
}): Promise<MediaSourceRecord> {
  const id = `src-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  try {
    await ensureMediaSeeded();
    const [inserted] = await db
      .insert(mediaSources)
      .values({
        id,
        name: input.name,
        provider: input.provider,
        sourceCategory: input.sourceCategory,
        officialWebsite: input.officialWebsite,
        apiEndpoint: input.apiEndpoint,
        authMethod: input.authMethod,
        connectionStatus: 'configured',
        permissionsScopes: ['feed:read'],
        rateLimitMaxPerHour: input.rateLimitMaxPerHour,
        rateLimitRemaining: input.rateLimitMaxPerHour,
        reliabilityStatus: 'Editorial Review Required',
        editorialReviewStatus: 'Pending Verification',
        termsUrl: input.termsUrl,
        attributionRequirements: input.attributionRequirements,
        redistributionAllowed: input.redistributionAllowed,
        enabled: true,
      })
      .returning();

    return {
      ...inserted,
      sourceCategory: inserted.sourceCategory as SourceCategory,
      lastSyncAt: null,
      nextSyncAt: null,
      rateLimitResetAt: null,
      connector: null,
    };
  } catch (error) {
    wrapDbError('createMediaSourceRepo', error);
  }
}

export async function listMediaAssetsRepo(opts: {
  includeRestricted: boolean;
  channel?: string;
  mediaType?: string;
  editorialClassification?: string;
  status?: string;
  search?: string;
}): Promise<MediaAssetFull[]> {
  if (!hasSqlConfig()) return [];
  try {
    await ensureMediaSeeded();
    const [
      assetRows,
      sourceRows,
      derivRows,
      attrRows,
      licRows,
      metaRows,
      trRows,
      capRows,
      tagRows,
      revRows,
      modRows,
      pubRows,
    ] = await Promise.all([
      db.select().from(mediaAssets).orderBy(desc(mediaAssets.ingestedAt)),
      db.select().from(mediaSources),
      db.select().from(mediaDerivatives),
      db.select().from(mediaAttributions),
      db.select().from(mediaLicenses),
      db.select().from(mediaMetadata),
      db.select().from(mediaTranscripts),
      db.select().from(mediaCaptions),
      db.select().from(mediaTags),
      db.select().from(mediaReviews).orderBy(desc(mediaReviews.reviewedAt)),
      db.select().from(mediaModerationEvents).orderBy(desc(mediaModerationEvents.createdAt)),
      db.select().from(mediaPublications).orderBy(desc(mediaPublications.createdAt)),
    ]);

    const sourceMap = new Map(sourceRows.map((s) => [s.id, s]));

    const hydrated: MediaAssetFull[] = assetRows
      .filter((a) => {
        if (!opts.includeRestricted) {
          if (a.isConfidentialEvidence || a.privacyClassification !== 'Public') return false;
          if (a.publicationStatus !== 'Published' && a.publicationStatus !== 'Approved') return false;
        }
        if (opts.mediaType && a.mediaType !== opts.mediaType) return false;
        if (opts.status && a.publicationStatus !== opts.status) return false;
        if (opts.editorialClassification && a.editorialClassification !== opts.editorialClassification) {
          return false;
        }
        return true;
      })
      .map((a) => {
        const src = sourceMap.get(a.sourceId);
        const attr = attrRows.find((r) => r.assetId === a.id);
        const lic = licRows.find((r) => r.assetId === a.id);
        const meta = metaRows.find((r) => r.assetId === a.id);
        const tr = trRows.find((r) => r.assetId === a.id);
        const cap = capRows.find((r) => r.assetId === a.id);
        const derivs: MediaDerivativeRecord[] = derivRows
          .filter((d) => d.assetId === a.id)
          .map((d) => ({
            id: d.id,
            assetId: d.assetId,
            variant: d.variant,
            storageRef: d.storageRef,
            deliveryUrl: a.signedUrlRequired
              ? buildMediaSignedUrl(a.id, d.variant, 900)
              : buildCdnDeliveryUrl(`/api/v1/media/stream/${encodeURIComponent(a.id)}?variant=${d.variant}`, a.cacheEpoch),
            mimeType: d.mimeType,
            width: d.width,
            height: d.height,
            bitrateKbps: d.bitrateKbps,
            sizeBytes: d.sizeBytes,
            waveformPeaks: d.waveformPeaks || null,
          }));

        return {
          id: a.id,
          sourceId: a.sourceId,
          sourceName: src?.name,
          sourceCategory: src?.sourceCategory as SourceCategory | undefined,
          uploaderUid: a.uploaderUid,
          uploaderName: a.uploaderName,
          categorySlug: a.categorySlug,
          title: a.title,
          description: a.description,
          mediaType: a.mediaType as MediaAssetFull['mediaType'],
          storageRef: a.storageRef,
          originalFilename: a.originalFilename,
          mimeType: a.mimeType,
          fileSize: a.fileSize,
          durationSec: a.durationSec,
          width: a.width,
          height: a.height,
          contentHash: a.contentHash,
          canonicalUrl: a.canonicalUrl,
          providerItemId: a.providerItemId,
          perceptualFingerprint: a.perceptualFingerprint,
          processingStatus: a.processingStatus as MediaLifecycleStatus,
          publicationStatus: a.publicationStatus as MediaLifecycleStatus,
          moderationState: a.moderationState as MediaLifecycleStatus,
          editorialClassification: a.editorialClassification as EditorialClassification,
          privacyClassification: a.privacyClassification as MediaAssetFull['privacyClassification'],
          retentionPolicy: a.retentionPolicy,
          isConfidentialEvidence: a.isConfidentialEvidence,
          signedUrlRequired: a.signedUrlRequired,
          cdnUrl: a.signedUrlRequired
            ? buildMediaSignedUrl(a.id, 'original', 900)
            : buildCdnDeliveryUrl(`/api/v1/media/stream/${encodeURIComponent(a.id)}?variant=original`, a.cacheEpoch),
          cacheEpoch: a.cacheEpoch,
          viewCount: a.viewCount,
          engagementCount: a.engagementCount,
          ingestedAt: a.ingestedAt.toISOString(),
          createdAt: a.createdAt.toISOString(),
          updatedAt: a.updatedAt.toISOString(),
          derivatives: derivs,
          tags: tagRows.filter((t) => t.assetId === a.id).map((t) => t.tag),
          attribution: attr
            ? {
                creatorName: attr.creatorName,
                organizationName: attr.organizationName,
                sourceUrl: attr.sourceUrl,
                attributionText: attr.attributionText,
                consentConfirmed: attr.consentConfirmed,
                copyrightCleared: attr.copyrightCleared,
              }
            : null,
          license: lic
            ? {
                licenseCode: lic.licenseCode,
                licenseName: lic.licenseName,
                usageRights: lic.usageRights,
                downloadPermitted: lic.downloadPermitted,
                redistributionPermitted: lic.redistributionPermitted,
              }
            : null,
          metadata: meta
            ? {
                languageCode: meta.languageCode,
                accessibilityAlt: meta.accessibilityAlt,
                ocrText: meta.ocrText,
                codecInfo: meta.codecInfo,
                exifSummary: meta.exifSummary || {},
                aiSummary: meta.aiSummary,
                aiSuggestedTopics: meta.aiSuggestedTopics || [],
                aiSensitivityFlag: meta.aiSensitivityFlag,
                aiRiskFlag: meta.aiRiskFlag,
                aiAdvisoryOnly: meta.aiAdvisoryOnly,
              }
            : null,
          transcript: tr
            ? {
                language: tr.language,
                method: tr.method,
                fullText: tr.fullText,
                segments: tr.segments || [],
              }
            : null,
          captions: cap
            ? {
                language: cap.language,
                format: cap.format,
                cues: cap.cues || [],
              }
            : null,
          reviews: revRows
            .filter((r) => r.assetId === a.id)
            .map((r): MediaReviewRecord => ({
              id: r.id,
              assetId: r.assetId,
              reviewerEmail: r.reviewerEmail,
              decision: r.decision as MediaLifecycleStatus,
              editorialClassification: r.editorialClassification as EditorialClassification,
              verificationNotes: r.verificationNotes,
              copyrightChecked: r.copyrightChecked,
              consentChecked: r.consentChecked,
              reason: r.reason,
              reviewedAt: r.reviewedAt.toISOString(),
            })),
          moderationEvents: modRows
            .filter((m) => m.assetId === a.id)
            .map((m): MediaModerationEventRecord => ({
              id: m.id,
              assetId: m.assetId,
              actorEmail: m.actorEmail,
              fromStatus: m.fromStatus,
              toStatus: m.toStatus,
              eventType: m.eventType,
              reason: m.reason,
              createdAt: m.createdAt.toISOString(),
            })),
          publications: pubRows
            .filter((p) => p.assetId === a.id)
            .map((p): MediaPublicationRecord => ({
              id: p.id,
              assetId: p.assetId,
              assetTitle: a.title,
              channelTarget: p.channelTarget as MediaChannelTarget,
              status: p.status as MediaPublicationRecord['status'],
              caption: p.caption,
              hashtags: p.hashtags || [],
              attributionLink: p.attributionLink,
              scheduledFor: p.scheduledFor ? p.scheduledFor.toISOString() : null,
              publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
              externalPostId: p.externalPostId,
              externalPostUrl: p.externalPostUrl,
              errorMessage: p.errorMessage,
              retryCount: p.retryCount,
              createdByEmail: p.createdByEmail,
              createdAt: p.createdAt.toISOString(),
            })),
        };
      });

    return hydrated.filter((item) => {
      if (opts.channel) {
        if (opts.channel === 'image_gallery' && item.mediaType !== 'image') return false;
        if (opts.channel === 'video_reel' && item.mediaType !== 'video') return false;
        if (opts.channel === 'audio_podcast' && item.mediaType !== 'audio') return false;
      }
      if (opts.search && opts.search.trim()) {
        const q = opts.search.trim().toLowerCase();
        const hay = `${item.title} ${item.description} ${item.tags.join(' ')} ${item.metadata?.aiSummary || ''} ${item.metadata?.ocrText || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  } catch (error) {
    wrapDbError('listMediaAssetsRepo', error);
  }
}

export async function getMediaAssetByIdRepo(
  assetId: string,
  includeRestricted: boolean
): Promise<MediaAssetFull | null> {
  const all = await listMediaAssetsRepo({ includeRestricted });
  return all.find((a) => a.id === assetId) || null;
}

export async function createIngestedAssetRepo(input: {
  id: string;
  sourceId: string;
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
  width: number | null;
  height: number | null;
  durationSec: number | null;
  contentHash: string;
  canonicalUrl: string | null;
  providerItemId: string | null;
  perceptualFingerprint: string | null;
  processingStatus: MediaLifecycleStatus;
  publicationStatus: MediaLifecycleStatus;
  moderationState: MediaLifecycleStatus;
  editorialClassification: EditorialClassification;
  privacyClassification: 'Public' | 'Restricted' | 'Confidential';
  isConfidentialEvidence: boolean;
  attributionCreator: string;
  attributionOrg: string;
  attributionText: string;
  sourceUrl: string | null;
  consentConfirmed: boolean;
  licenseCode: string;
  tags: string[];
  codecInfo: string;
}): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await ensureMediaSeeded();
    const signedUrlRequired = input.isConfidentialEvidence || input.privacyClassification !== 'Public';
    await db.insert(mediaAssets).values({
      id: input.id,
      sourceId: input.sourceId,
      uploaderUid: input.uploaderUid,
      uploaderName: input.uploaderName,
      categorySlug: input.categorySlug,
      title: input.title,
      description: input.description,
      mediaType: input.mediaType,
      storageRef: input.storageRef,
      originalFilename: input.originalFilename,
      mimeType: input.mimeType,
      fileSize: input.fileSize,
      width: input.width,
      height: input.height,
      durationSec: input.durationSec,
      contentHash: input.contentHash,
      canonicalUrl: input.canonicalUrl,
      providerItemId: input.providerItemId,
      perceptualFingerprint: input.perceptualFingerprint,
      processingStatus: input.processingStatus,
      publicationStatus: input.publicationStatus,
      moderationState: input.moderationState,
      editorialClassification: input.editorialClassification,
      privacyClassification: input.privacyClassification,
      isConfidentialEvidence: input.isConfidentialEvidence,
      signedUrlRequired,
      cdnUrl: null,
      cacheEpoch: 1,
    });

    await db.insert(mediaAttributions).values({
      id: `attr-${input.id}`,
      assetId: input.id,
      creatorName: input.attributionCreator,
      organizationName: input.attributionOrg,
      sourceUrl: input.sourceUrl,
      attributionText: input.attributionText,
      consentConfirmed: input.consentConfirmed,
      copyrightCleared: false,
    });

    await db.insert(mediaLicenses).values({
      id: `lic-${input.id}`,
      assetId: input.id,
      licenseCode: input.isConfidentialEvidence ? 'RESTRICTED-VAULT' : input.licenseCode || 'CC-BY-4.0',
      licenseName: input.isConfidentialEvidence ? 'Confidential Evidence Vault' : 'Platform Verification License',
      usageRights: input.isConfidentialEvidence
        ? 'Confidential investigative access only.'
        : 'Pending editorial verification before public delivery.',
      downloadPermitted: !input.isConfidentialEvidence,
      redistributionPermitted: false,
    });

    await db.insert(mediaMetadata).values({
      id: `meta-${input.id}`,
      assetId: input.id,
      languageCode: 'en-ZA',
      accessibilityAlt: `${input.title} (${input.editorialClassification})`,
      codecInfo: input.codecInfo,
      aiAdvisoryOnly: true,
      searchDocument: `${input.title} ${input.description} ${input.tags.join(' ')}`.toLowerCase(),
    });

    for (const tag of input.tags.slice(0, 8)) {
      await db.insert(mediaTags).values({
        id: `tag-${input.id}-${crypto.randomBytes(2).toString('hex')}`,
        assetId: input.id,
        tag: tag.slice(0, 48),
      });
    }
  } catch (error) {
    wrapDbError('createIngestedAssetRepo', error);
  }
}

export async function finalizeProcessedAssetRepo(input: {
  assetId: string;
  storageRef: string;
  nextStatus: MediaLifecycleStatus;
  signedUrlRequired: boolean;
  derivatives: MediaDerivativeRecord[];
  transcriptText?: string;
  transcriptSegments?: MediaTranscriptSegment[];
  captionCues?: MediaCaptionCue[];
  searchDocument: string;
}): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    const cdnUrl = input.signedUrlRequired
      ? buildMediaSignedUrl(input.assetId, 'original', 900)
      : buildCdnDeliveryUrl(`/api/v1/media/stream/${encodeURIComponent(input.assetId)}?variant=original`, 1);

    await db
      .update(mediaAssets)
      .set({
        storageRef: input.storageRef,
        processingStatus: input.nextStatus,
        publicationStatus: input.nextStatus,
        moderationState: input.nextStatus,
        signedUrlRequired: input.signedUrlRequired,
        cdnUrl,
        updatedAt: new Date(),
      })
      .where(eq(mediaAssets.id, input.assetId));

    for (const d of input.derivatives) {
      await db
        .insert(mediaDerivatives)
        .values({
          id: d.id,
          assetId: input.assetId,
          variant: d.variant,
          storageRef: d.storageRef,
          deliveryUrl: d.deliveryUrl,
          mimeType: d.mimeType,
          width: d.width,
          height: d.height,
          bitrateKbps: d.bitrateKbps,
          sizeBytes: d.sizeBytes,
          waveformPeaks: d.waveformPeaks,
        })
        .onConflictDoNothing();
    }

    if (input.transcriptText) {
      await db.insert(mediaTranscripts).values({
        id: `tr-${input.assetId}`,
        assetId: input.assetId,
        language: 'en-ZA',
        method: 'pipeline_indexed',
        fullText: input.transcriptText,
        segments: input.transcriptSegments || [],
      });
    }

    if (input.captionCues && input.captionCues.length > 0) {
      await db.insert(mediaCaptions).values({
        id: `cap-${input.assetId}`,
        assetId: input.assetId,
        language: 'en-ZA',
        format: 'vtt',
        cues: input.captionCues,
      });
    }

    await db
      .update(mediaMetadata)
      .set({ searchDocument: input.searchDocument, updatedAt: new Date() })
      .where(eq(mediaMetadata.assetId, input.assetId));
  } catch (error) {
    wrapDbError('finalizeProcessedAssetRepo', error);
  }
}

export async function applyEditorialReviewRepo(input: {
  assetId: string;
  reviewerUid: string;
  reviewerEmail: string;
  decision: MediaLifecycleStatus;
  editorialClassification: EditorialClassification;
  verificationNotes: string;
  copyrightChecked: boolean;
  consentChecked: boolean;
  reason: string;
}): Promise<MediaAssetFull | null> {
  if (!hasSqlConfig()) return null;
  try {
    const existing = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, input.assetId))
      .limit(1);
    const asset = existing[0];
    if (!asset) return null;

    if (asset.isConfidentialEvidence && input.decision === 'Published') {
      throw new Error('Confidential survivor evidence cannot be published to public media channels.');
    }

    const nextEpoch = asset.cacheEpoch + 1;
    const isRestricted =
      input.decision === 'Restricted' ||
      input.decision === 'Removed' ||
      asset.isConfidentialEvidence;
    const nextCdnUrl = isRestricted
      ? buildMediaSignedUrl(asset.id, 'original', 900)
      : buildCdnDeliveryUrl(`/api/v1/media/stream/${encodeURIComponent(asset.id)}?variant=original`, nextEpoch);

    await db
      .update(mediaAssets)
      .set({
        publicationStatus: input.decision,
        moderationState: input.decision,
        editorialClassification: input.editorialClassification,
        privacyClassification: isRestricted ? 'Restricted' : asset.privacyClassification,
        signedUrlRequired: isRestricted,
        cdnUrl: nextCdnUrl,
        cacheEpoch: nextEpoch,
        updatedAt: new Date(),
      })
      .where(eq(mediaAssets.id, input.assetId));

    await db
      .update(mediaAttributions)
      .set({
        copyrightCleared: input.copyrightChecked,
        consentConfirmed: input.consentChecked,
      })
      .where(eq(mediaAttributions.assetId, input.assetId));

    await db.insert(mediaReviews).values({
      id: `rev-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      assetId: input.assetId,
      reviewerUid: input.reviewerUid,
      reviewerEmail: input.reviewerEmail,
      decision: input.decision,
      editorialClassification: input.editorialClassification,
      verificationNotes: input.verificationNotes,
      copyrightChecked: input.copyrightChecked,
      consentChecked: input.consentChecked,
      reason: input.reason,
    });

    await db.insert(mediaModerationEvents).values({
      id: `mev-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      assetId: input.assetId,
      actorEmail: input.reviewerEmail,
      fromStatus: asset.publicationStatus,
      toStatus: input.decision,
      eventType: `EDITORIAL_${input.decision.toUpperCase().replace(/\s+/g, '_')}`,
      reason: input.reason,
    });

    return getMediaAssetByIdRepo(input.assetId, true);
  } catch (error) {
    if (error instanceof Error && error.message.includes('Confidential survivor evidence')) {
      throw error;
    }
    wrapDbError('applyEditorialReviewRepo', error);
  }
}

export async function saveAiAdvisoryRepo(input: {
  assetId: string;
  aiSummary: string;
  aiSuggestedTopics: string[];
  languageCode: string;
  aiSensitivityFlag: string | null;
  aiRiskFlag: string | null;
}): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    const existing = await db
      .select({ isConfidential: mediaAssets.isConfidentialEvidence })
      .from(mediaAssets)
      .where(eq(mediaAssets.id, input.assetId))
      .limit(1);
    if (existing[0]?.isConfidential) {
      throw new Error('Confidential evidence assets are excluded from external AI processing.');
    }

    await db
      .update(mediaMetadata)
      .set({
        aiSummary: input.aiSummary,
        aiSuggestedTopics: input.aiSuggestedTopics,
        languageCode: input.languageCode,
        aiSensitivityFlag: input.aiSensitivityFlag,
        aiRiskFlag: input.aiRiskFlag,
        aiAdvisoryOnly: true,
        updatedAt: new Date(),
      })
      .where(eq(mediaMetadata.assetId, input.assetId));
  } catch (error) {
    if (error instanceof Error && error.message.includes('Confidential evidence')) {
      throw error;
    }
    wrapDbError('saveAiAdvisoryRepo', error);
  }
}

export async function listExistingDedupCandidatesRepo() {
  if (!hasSqlConfig()) return [];
  try {
    await ensureMediaSeeded();
    return await db
      .select({
        id: mediaAssets.id,
        contentHash: mediaAssets.contentHash,
        canonicalUrl: mediaAssets.canonicalUrl,
        sourceId: mediaAssets.sourceId,
        providerItemId: mediaAssets.providerItemId,
        perceptualFingerprint: mediaAssets.perceptualFingerprint,
      })
      .from(mediaAssets);
  } catch (error) {
    wrapDbError('listExistingDedupCandidatesRepo', error);
  }
}

export async function listMediaJobsRepo(): Promise<MediaIngestionJobRecord[]> {
  if (!hasSqlConfig()) return [];
  try {
    await ensureMediaSeeded();
    const rows = await db
      .select()
      .from(mediaIngestionJobs)
      .orderBy(desc(mediaIngestionJobs.createdAt))
      .limit(60);
    return rows.map((j) => ({
      id: j.id,
      assetId: j.assetId,
      sourceId: j.sourceId,
      idempotencyKey: j.idempotencyKey,
      ingestionChannel: j.ingestionChannel,
      stage: j.stage,
      status: j.status,
      attempts: j.attempts,
      maxAttempts: j.maxAttempts,
      deadLettered: j.deadLettered,
      processingTimeMs: j.processingTimeMs,
      duplicateOfAssetId: j.duplicateOfAssetId,
      errorMessage: j.errorMessage,
      createdAt: j.createdAt.toISOString(),
      updatedAt: j.updatedAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('listMediaJobsRepo', error);
  }
}

export async function upsertIngestionJobRepo(input: {
  id: string;
  assetId: string | null;
  sourceId: string;
  idempotencyKey: string;
  ingestionChannel: string;
  stage: string;
  status: string;
  attempts: number;
  deadLettered: boolean;
  processingTimeMs?: number | null;
  duplicateOfAssetId?: string | null;
  errorMessage?: string | null;
}): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    const existing = await db
      .select({ id: mediaIngestionJobs.id })
      .from(mediaIngestionJobs)
      .where(eq(mediaIngestionJobs.id, input.id))
      .limit(1);
    if (existing[0]) {
      await db
        .update(mediaIngestionJobs)
        .set({
          assetId: input.assetId,
          stage: input.stage,
          status: input.status,
          attempts: input.attempts,
          deadLettered: input.deadLettered,
          processingTimeMs: input.processingTimeMs ?? null,
          duplicateOfAssetId: input.duplicateOfAssetId ?? null,
          errorMessage: input.errorMessage ?? null,
          updatedAt: new Date(),
        })
        .where(eq(mediaIngestionJobs.id, input.id));
    } else {
      await db.insert(mediaIngestionJobs).values({
        id: input.id,
        assetId: input.assetId,
        sourceId: input.sourceId,
        idempotencyKey: input.idempotencyKey,
        ingestionChannel: input.ingestionChannel,
        stage: input.stage,
        status: input.status,
        attempts: input.attempts,
        maxAttempts: 3,
        deadLettered: input.deadLettered,
        processingTimeMs: input.processingTimeMs ?? null,
        duplicateOfAssetId: input.duplicateOfAssetId ?? null,
        errorMessage: input.errorMessage ?? null,
      });
    }
  } catch (error) {
    wrapDbError('upsertIngestionJobRepo', error);
  }
}

export async function recordProcessingErrorRepo(input: {
  jobId: string | null;
  assetId: string | null;
  stage: string;
  errorCode: string;
  errorMessage: string;
  retryable: boolean;
  deadLettered: boolean;
}): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.insert(mediaProcessingErrors).values({
      id: `err-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      jobId: input.jobId,
      assetId: input.assetId,
      stage: input.stage,
      errorCode: input.errorCode,
      errorMessage: input.errorMessage,
      retryable: input.retryable,
      deadLettered: input.deadLettered,
      resolved: false,
    });
  } catch (error) {
    wrapDbError('recordProcessingErrorRepo', error);
  }
}

export async function createMediaPublicationRepo(input: {
  assetId: string;
  channelTarget: MediaChannelTarget;
  status: MediaPublicationRecord['status'];
  caption: string;
  hashtags: string[];
  attributionLink: string | null;
  scheduledFor: Date | null;
  publishedAt: Date | null;
  externalPostId: string | null;
  externalPostUrl: string | null;
  errorMessage: string | null;
  createdByEmail: string;
}): Promise<MediaPublicationRecord> {
  const id = `pub-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  try {
    const [inserted] = await db
      .insert(mediaPublications)
      .values({
        id,
        assetId: input.assetId,
        channelTarget: input.channelTarget,
        status: input.status,
        caption: input.caption,
        hashtags: input.hashtags,
        attributionLink: input.attributionLink,
        scheduledFor: input.scheduledFor,
        publishedAt: input.publishedAt,
        externalPostId: input.externalPostId,
        externalPostUrl: input.externalPostUrl,
        errorMessage: input.errorMessage,
        retryCount: 0,
        createdByEmail: input.createdByEmail,
      })
      .returning();

    return {
      id: inserted.id,
      assetId: inserted.assetId,
      channelTarget: inserted.channelTarget as MediaChannelTarget,
      status: inserted.status as MediaPublicationRecord['status'],
      caption: inserted.caption,
      hashtags: inserted.hashtags || [],
      attributionLink: inserted.attributionLink,
      scheduledFor: inserted.scheduledFor ? inserted.scheduledFor.toISOString() : null,
      publishedAt: inserted.publishedAt ? inserted.publishedAt.toISOString() : null,
      externalPostId: inserted.externalPostId,
      externalPostUrl: inserted.externalPostUrl,
      errorMessage: inserted.errorMessage,
      retryCount: inserted.retryCount,
      createdByEmail: inserted.createdByEmail,
      createdAt: inserted.createdAt.toISOString(),
    };
  } catch (error) {
    wrapDbError('createMediaPublicationRepo', error);
  }
}

export async function listMediaPublicationsRepo(): Promise<MediaPublicationRecord[]> {
  if (!hasSqlConfig()) return [];
  try {
    await ensureMediaSeeded();
    const [pubs, assets] = await Promise.all([
      db.select().from(mediaPublications).orderBy(desc(mediaPublications.createdAt)).limit(60),
      db.select({ id: mediaAssets.id, title: mediaAssets.title }).from(mediaAssets),
    ]);
    const titleMap = new Map(assets.map((a) => [a.id, a.title]));
    return pubs.map((p) => ({
      id: p.id,
      assetId: p.assetId,
      assetTitle: titleMap.get(p.assetId) || p.assetId,
      channelTarget: p.channelTarget as MediaChannelTarget,
      status: p.status as MediaPublicationRecord['status'],
      caption: p.caption,
      hashtags: p.hashtags || [],
      attributionLink: p.attributionLink,
      scheduledFor: p.scheduledFor ? p.scheduledFor.toISOString() : null,
      publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
      externalPostId: p.externalPostId,
      externalPostUrl: p.externalPostUrl,
      errorMessage: p.errorMessage,
      retryCount: p.retryCount,
      createdByEmail: p.createdByEmail,
      createdAt: p.createdAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('listMediaPublicationsRepo', error);
  }
}

export async function updatePublicationRepo(
  pubId: string,
  patch: {
    status: MediaPublicationRecord['status'];
    externalPostId?: string | null;
    externalPostUrl?: string | null;
    errorMessage?: string | null;
    publishedAt?: Date | null;
    incrementRetry?: boolean;
  }
): Promise<MediaPublicationRecord | null> {
  if (!hasSqlConfig()) return null;
  try {
    const existing = await db
      .select()
      .from(mediaPublications)
      .where(eq(mediaPublications.id, pubId))
      .limit(1);
    const current = existing[0];
    if (!current) return null;

    const [updated] = await db
      .update(mediaPublications)
      .set({
        status: patch.status,
        externalPostId: patch.externalPostId ?? current.externalPostId,
        externalPostUrl: patch.externalPostUrl ?? current.externalPostUrl,
        errorMessage: patch.errorMessage ?? null,
        publishedAt: patch.publishedAt ?? current.publishedAt,
        retryCount: patch.incrementRetry ? current.retryCount + 1 : current.retryCount,
        updatedAt: new Date(),
      })
      .where(eq(mediaPublications.id, pubId))
      .returning();

    return {
      id: updated.id,
      assetId: updated.assetId,
      channelTarget: updated.channelTarget as MediaChannelTarget,
      status: updated.status as MediaPublicationRecord['status'],
      caption: updated.caption,
      hashtags: updated.hashtags || [],
      attributionLink: updated.attributionLink,
      scheduledFor: updated.scheduledFor ? updated.scheduledFor.toISOString() : null,
      publishedAt: updated.publishedAt ? updated.publishedAt.toISOString() : null,
      externalPostId: updated.externalPostId,
      externalPostUrl: updated.externalPostUrl,
      errorMessage: updated.errorMessage,
      retryCount: updated.retryCount,
      createdByEmail: updated.createdByEmail,
      createdAt: updated.createdAt.toISOString(),
    };
  } catch (error) {
    wrapDbError('updatePublicationRepo', error);
  }
}

export async function recordAccessLogRepo(input: {
  assetId: string;
  actorUid: string;
  accessType: string;
  isSignedUrl: boolean;
  statusCode: number;
}): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.insert(mediaAccessLogs).values({
      id: `acc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      assetId: input.assetId,
      actorUid: input.actorUid,
      accessType: input.accessType,
      isSignedUrl: input.isSignedUrl,
      statusCode: input.statusCode,
    });
    if (input.statusCode === 200) {
      const rows = await db
        .select({ viewCount: mediaAssets.viewCount })
        .from(mediaAssets)
        .where(eq(mediaAssets.id, input.assetId))
        .limit(1);
      if (rows[0]) {
        await db
          .update(mediaAssets)
          .set({ viewCount: rows[0].viewCount + 1 })
          .where(eq(mediaAssets.id, input.assetId));
      }
    }
  } catch {
    // Non-blocking audit telemetry
  }
}

export async function recordSyncLogRepo(input: {
  sourceId: string;
  connectorId?: string | null;
  status: string;
  itemsDiscovered: number;
  itemsIngested: number;
  duplicatesSkipped: number;
  rateLimitRemaining: number | null;
  durationMs: number;
  errorMessage?: string | null;
}): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.insert(mediaSyncLogs).values({
      id: `sync-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      sourceId: input.sourceId,
      connectorId: input.connectorId || null,
      status: input.status,
      itemsDiscovered: input.itemsDiscovered,
      itemsIngested: input.itemsIngested,
      duplicatesSkipped: input.duplicatesSkipped,
      rateLimitRemaining: input.rateLimitRemaining,
      durationMs: input.durationMs,
      errorMessage: input.errorMessage || null,
    });
    await db
      .update(mediaSources)
      .set({
        lastSyncAt: new Date(),
        nextSyncAt: new Date(Date.now() + 3600 * 1000),
        rateLimitRemaining: input.rateLimitRemaining ?? 50,
        updatedAt: new Date(),
      })
      .where(eq(mediaSources.id, input.sourceId));
  } catch (error) {
    wrapDbError('recordSyncLogRepo', error);
  }
}

export async function getConnectorByProviderRepo(provider: string) {
  if (!hasSqlConfig()) return null;
  try {
    await ensureMediaSeeded();
    const rows = await db
      .select()
      .from(mediaConnectors)
      .where(eq(mediaConnectors.provider, provider))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    wrapDbError('getConnectorByProviderRepo', error);
  }
}

export async function saveConnectorOAuthRepo(input: {
  provider: string;
  status: string;
  accountHandle: string | null;
  encryptedAccessToken: string | null;
  encryptedRefreshToken: string | null;
  tokenExpiresAt: Date | null;
  tokenHealth: string;
  grantedScopes: string[];
  lastError: string | null;
}): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await ensureMediaSeeded();
    await db
      .update(mediaConnectors)
      .set({
        status: input.status,
        accountHandle: input.accountHandle,
        encryptedAccessToken: input.encryptedAccessToken,
        encryptedRefreshToken: input.encryptedRefreshToken,
        tokenExpiresAt: input.tokenExpiresAt,
        tokenHealth: input.tokenHealth,
        grantedScopes: input.grantedScopes,
        lastError: input.lastError,
        lastRefreshedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(mediaConnectors.provider, input.provider));

    const conn = await getConnectorByProviderRepo(input.provider);
    if (conn) {
      await db
        .update(mediaSources)
        .set({
          connectionStatus: input.status,
          permissionsScopes: input.grantedScopes,
          updatedAt: new Date(),
        })
        .where(eq(mediaSources.id, conn.sourceId));
    }
  } catch (error) {
    wrapDbError('saveConnectorOAuthRepo', error);
  }
}

export async function getMediaAnalyticsRepo(): Promise<MediaAnalyticsSummary> {
  if (!hasSqlConfig()) {
    return {
      totalAssetsIngested: 0,
      awaitingProcessing: 0,
      processingSuccessRatePct: 100,
      processingFailureRatePct: 0,
      queueDepth: 0,
      deadLetterCount: 0,
      avgProcessingTimeMs: 0,
      storageUsageBytes: 0,
      moderationQueueVolume: 0,
      publishedCount: 0,
      restrictedCount: 0,
      totalViews: 0,
      totalEngagements: 0,
      publishingSuccessRatePct: 100,
      publishingFailureRatePct: 0,
      rateLimitEventsCount: 0,
      cdnDeliveryHits: 0,
      signedAccessGrants: 0,
      statusBreakdown: [],
      sourceHealth: [],
      recentSyncLogs: [],
      recentErrors: [],
    };
  }
  try {
    await ensureMediaSeeded();
    const [assets, jobs, derivs, pubs, sources, syncs, errs, accLogs] = await Promise.all([
      db.select().from(mediaAssets),
      db.select().from(mediaIngestionJobs),
      db.select().from(mediaDerivatives),
      db.select().from(mediaPublications),
      db.select().from(mediaSources),
      db.select().from(mediaSyncLogs).orderBy(desc(mediaSyncLogs.syncedAt)).limit(20),
      db.select().from(mediaProcessingErrors).orderBy(desc(mediaProcessingErrors.createdAt)).limit(20),
      db.select().from(mediaAccessLogs),
    ]);

    const statusCounts = new Map<string, number>();
    let totalViews = 0;
    let totalEngagements = 0;
    let assetBytes = 0;
    for (const a of assets) {
      statusCounts.set(a.publicationStatus, (statusCounts.get(a.publicationStatus) || 0) + 1);
      totalViews += a.viewCount;
      totalEngagements += a.engagementCount;
      assetBytes += a.fileSize;
    }
    const derivBytes = derivs.reduce((sum, d) => sum + d.sizeBytes, 0);

    const failedJobs = jobs.filter((j) => j.status === 'failed' || j.deadLettered).length;
    const completedJobs = jobs.filter((j) => j.status === 'completed' || j.status === 'awaiting_review').length;
    const totalTerminalJobs = completedJobs + failedJobs;
    const processingSuccessRatePct =
      totalTerminalJobs > 0 ? Math.round((completedJobs / totalTerminalJobs) * 100) : 100;
    const avgProcessingTimeMs =
      jobs.filter((j) => typeof j.processingTimeMs === 'number').length > 0
        ? Math.round(
            jobs
              .filter((j) => typeof j.processingTimeMs === 'number')
              .reduce((s, j) => s + (j.processingTimeMs || 0), 0) /
              jobs.filter((j) => typeof j.processingTimeMs === 'number').length
          )
        : 0;

    const failedPubs = pubs.filter((p) => p.status === 'failed').length;
    const okPubs = pubs.filter((p) => p.status === 'published').length;
    const totalTermPubs = okPubs + failedPubs;

    return {
      totalAssetsIngested: assets.length,
      awaitingProcessing: jobs.filter((j) => j.status === 'queued' || j.status === 'processing').length,
      processingSuccessRatePct,
      processingFailureRatePct: 100 - processingSuccessRatePct,
      queueDepth: jobs.filter((j) => j.status === 'queued' || j.status === 'processing').length,
      deadLetterCount: jobs.filter((j) => j.deadLettered).length,
      avgProcessingTimeMs,
      storageUsageBytes: assetBytes + derivBytes,
      moderationQueueVolume: assets.filter(
        (a) => a.publicationStatus === 'Awaiting review' || a.publicationStatus === 'Quarantined'
      ).length,
      publishedCount: assets.filter((a) => a.publicationStatus === 'Published').length,
      restrictedCount: assets.filter(
        (a) => a.publicationStatus === 'Restricted' || a.isConfidentialEvidence
      ).length,
      totalViews,
      totalEngagements,
      publishingSuccessRatePct: totalTermPubs > 0 ? Math.round((okPubs / totalTermPubs) * 100) : 100,
      publishingFailureRatePct: totalTermPubs > 0 ? Math.round((failedPubs / totalTermPubs) * 100) : 0,
      rateLimitEventsCount: syncs.filter((s) => s.status === 'rate_limited').length,
      cdnDeliveryHits: accLogs.filter((l) => !l.isSignedUrl && l.statusCode === 200).length,
      signedAccessGrants: accLogs.filter((l) => l.isSignedUrl && l.statusCode === 200).length,
      statusBreakdown: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
      sourceHealth: sources.map((s) => ({
        sourceId: s.id,
        name: s.name,
        provider: s.provider,
        connectionStatus: s.connectionStatus,
        rateLimitRemaining: s.rateLimitRemaining,
        rateLimitMaxPerHour: s.rateLimitMaxPerHour,
        lastSyncAt: s.lastSyncAt ? s.lastSyncAt.toISOString() : null,
      })),
      recentSyncLogs: syncs.map((s): MediaSyncLogRecord => ({
        id: s.id,
        sourceId: s.sourceId,
        connectorId: s.connectorId,
        status: s.status,
        itemsDiscovered: s.itemsDiscovered,
        itemsIngested: s.itemsIngested,
        duplicatesSkipped: s.duplicatesSkipped,
        rateLimitRemaining: s.rateLimitRemaining,
        durationMs: s.durationMs,
        errorMessage: s.errorMessage,
        syncedAt: s.syncedAt.toISOString(),
      })),
      recentErrors: errs.map((e): MediaProcessingErrorRecord => ({
        id: e.id,
        jobId: e.jobId,
        assetId: e.assetId,
        stage: e.stage,
        errorCode: e.errorCode,
        errorMessage: e.errorMessage,
        retryable: e.retryable,
        deadLettered: e.deadLettered,
        resolved: e.resolved,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    wrapDbError('getMediaAnalyticsRepo', error);
  }
}

export async function cleanupTestMediaAssetsRepo(titlePrefix = 'DLQ Recovery Test '): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.delete(mediaAssets).where(like(mediaAssets.title, `${titlePrefix}%`));
    await db.delete(mediaIngestionJobs).where(like(mediaIngestionJobs.idempotencyKey, 'test-%'));
  } catch (error) {
    wrapDbError('cleanupTestMediaAssetsRepo', error);
  }
}

