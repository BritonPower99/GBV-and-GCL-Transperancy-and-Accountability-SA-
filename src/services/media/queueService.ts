import crypto from 'node:crypto';
import type {
  EditorialClassification,
  MediaIngestionJobRecord,
  MediaLifecycleStatus,
} from '../../types/media.ts';
import {
  computePerceptualFingerprint,
  computeSha256Hex,
  findDuplicateMediaAsset,
  normalizeCanonicalUrl,
} from './dedupService.ts';
import {
  generateProcessingDerivatives,
  moveQuarantinedToOriginals,
  readObjectBuffer,
  writeObjectBytes,
} from './storageService.ts';
import { validateIncomingMediaBuffer } from './validationService.ts';
import {
  createIngestedAssetRepo,
  finalizeProcessedAssetRepo,
  listExistingDedupCandidatesRepo,
  recordProcessingErrorRepo,
  upsertIngestionJobRepo,
} from '../../db/mediaRepository.ts';

export interface MediaIngestionRequest {
  sourceId: string;
  ingestionChannel: 'rest_upload' | 'rss_poll' | 'webhook' | 'editorial_upload' | 'community_upload';
  idempotencyKey?: string;
  uploaderUid: string | null;
  uploaderName: string;
  categorySlug: string;
  title: string;
  description: string;
  filename: string;
  declaredMime: string;
  buffer: Buffer;
  sourceUrl?: string | null;
  providerItemId?: string | null;
  attributionCreator: string;
  attributionOrg: string;
  attributionText: string;
  consentConfirmed: boolean;
  licenseCode?: string;
  editorialClassification?: EditorialClassification;
  privacyClassification?: 'Public' | 'Restricted' | 'Confidential';
  isConfidentialEvidence?: boolean;
  tags?: string[];
  simulateTransientFailure?: boolean;
}

export interface IngestionResult {
  jobId: string;
  assetId: string | null;
  duplicate: boolean;
  duplicateOfAssetId: string | null;
  duplicateReason?: string;
  status: MediaLifecycleStatus;
  quarantined: boolean;
  errorCode?: string;
  errorMessage?: string;
  processingTimeMs: number;
}

// In-memory worker queue + idempotency registry (BullMQ/Redis-compatible semantics)
const processedIdempotencyCache = new Map<string, IngestionResult>();
const queuedPayloads = new Map<string, { req: MediaIngestionRequest; assetId: string; attempts: number }>();

export function computeBackoffDelayMs(attempt: number, baseMs = 25): number {
  const exp = Math.min(4, Math.max(0, attempt - 1));
  return baseMs * Math.pow(2, exp);
}

export async function ingestMediaThroughPipeline(
  req: MediaIngestionRequest,
  opts: { skipAsyncDelay?: boolean } = {}
): Promise<IngestionResult> {
  const startedAt = Date.now();
  const idempotencyKey =
    req.idempotencyKey ||
    `${req.sourceId}:${computeSha256Hex(req.buffer).slice(0, 16)}:${req.providerItemId || req.filename}`;

  const cached = processedIdempotencyCache.get(idempotencyKey);
  if (cached) {
    return cached;
  }

  const jobId = `job-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const contentHash = computeSha256Hex(req.buffer);
  const canonicalUrl = normalizeCanonicalUrl(req.sourceUrl);
  const perceptualFingerprint = computePerceptualFingerprint(req.buffer, req.title);

  // Stage 1 — Ingestion Gateway & Deduplication
  const existingCandidates = await listExistingDedupCandidatesRepo();
  const dupMatch = findDuplicateMediaAsset(
    {
      contentHash,
      canonicalUrl,
      sourceId: req.sourceId,
      providerItemId: req.providerItemId || null,
      perceptualFingerprint,
    },
    existingCandidates
  );

  if (dupMatch) {
    await upsertIngestionJobRepo({
      id: jobId,
      assetId: dupMatch.matchedAssetId,
      sourceId: req.sourceId,
      idempotencyKey,
      ingestionChannel: req.ingestionChannel,
      stage: 'Stage 1 — Deduplication Gate',
      status: 'deduplicated',
      attempts: 1,
      deadLettered: false,
      processingTimeMs: Date.now() - startedAt,
      duplicateOfAssetId: dupMatch.matchedAssetId,
    });
    const dupRes: IngestionResult = {
      jobId,
      assetId: dupMatch.matchedAssetId,
      duplicate: true,
      duplicateOfAssetId: dupMatch.matchedAssetId,
      duplicateReason: dupMatch.matchReason,
      status: 'Received',
      quarantined: false,
      processingTimeMs: Date.now() - startedAt,
    };
    processedIdempotencyCache.set(idempotencyKey, dupRes);
    return dupRes;
  }

  // Write raw incoming bytes strictly to quarantine first
  const assetId = `med-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const quarantineObj = writeObjectBytes('quarantine', `${assetId}_${req.filename}`, req.buffer);

  await upsertIngestionJobRepo({
    id: jobId,
    assetId: null,
    sourceId: req.sourceId,
    idempotencyKey,
    ingestionChannel: req.ingestionChannel,
    stage: 'Stage 2 — Validation & Security Scan',
    status: 'processing',
    attempts: 1,
    deadLettered: false,
  });

  // Stage 2 — Validation & Security Scanning
  const validation = validateIncomingMediaBuffer({
    buffer: req.buffer,
    declaredMime: req.declaredMime,
    filename: req.filename,
    sourceUrl: req.sourceUrl,
    attributionText: req.attributionText,
    consentConfirmed: req.consentConfirmed,
  });

  const isConfidential = Boolean(req.isConfidentialEvidence || req.privacyClassification === 'Confidential');
  const privacy = isConfidential
    ? 'Confidential'
    : req.privacyClassification === 'Restricted'
      ? 'Restricted'
      : 'Public';

  const editorialClass: EditorialClassification =
    req.editorialClassification || 'Community-submitted material';

  if (!validation.ok) {
    // Persist quarantined metadata & error record so moderators can inspect without touching public feeds
    await createIngestedAssetRepo({
      id: assetId,
      sourceId: req.sourceId,
      uploaderUid: req.uploaderUid,
      uploaderName: req.uploaderName,
      categorySlug: req.categorySlug,
      title: req.title,
      description: req.description,
      mediaType: validation.mediaType,
      storageRef: quarantineObj.storageRef,
      originalFilename: validation.sanitizedFilename,
      mimeType: validation.verifiedMime,
      fileSize: req.buffer.length,
      width: null,
      height: null,
      durationSec: null,
      contentHash,
      canonicalUrl,
      providerItemId: req.providerItemId || null,
      perceptualFingerprint,
      processingStatus: 'Quarantined',
      publicationStatus: 'Quarantined',
      moderationState: 'Quarantined',
      editorialClassification: editorialClass,
      privacyClassification: 'Restricted',
      isConfidentialEvidence: isConfidential,
      attributionCreator: req.attributionCreator,
      attributionOrg: req.attributionOrg,
      attributionText: req.attributionText,
      sourceUrl: canonicalUrl,
      consentConfirmed: req.consentConfirmed,
      licenseCode: req.licenseCode || 'CC-BY-4.0',
      tags: req.tags || [],
      codecInfo: validation.codecInfo,
    });

    await upsertIngestionJobRepo({
      id: jobId,
      assetId,
      sourceId: req.sourceId,
      idempotencyKey,
      ingestionChannel: req.ingestionChannel,
      stage: 'Stage 2 — Security Quarantine',
      status: 'quarantined',
      attempts: 1,
      deadLettered: false,
      processingTimeMs: Date.now() - startedAt,
      errorMessage: validation.errorMessage,
    });

    await recordProcessingErrorRepo({
      jobId,
      assetId,
      stage: 'Stage 2 — Validation',
      errorCode: validation.errorCode || 'VALIDATION_FAILED',
      errorMessage: validation.errorMessage || 'Validation failed.',
      retryable: false,
      deadLettered: false,
    });

    return {
      jobId,
      assetId,
      duplicate: false,
      duplicateOfAssetId: null,
      status: 'Quarantined',
      quarantined: true,
      errorCode: validation.errorCode,
      errorMessage: validation.errorMessage,
      processingTimeMs: Date.now() - startedAt,
    };
  }

  // Validated: store initial asset record in Processing state
  await createIngestedAssetRepo({
    id: assetId,
    sourceId: req.sourceId,
    uploaderUid: req.uploaderUid,
    uploaderName: req.uploaderName,
    categorySlug: req.categorySlug,
    title: req.title,
    description: req.description,
    mediaType: validation.mediaType,
    storageRef: quarantineObj.storageRef,
    originalFilename: validation.sanitizedFilename,
    mimeType: validation.verifiedMime,
    fileSize: req.buffer.length,
    width: validation.width,
    height: validation.height,
    durationSec: validation.durationSec,
    contentHash,
    canonicalUrl,
    providerItemId: req.providerItemId || null,
    perceptualFingerprint,
    processingStatus: 'Processing',
    publicationStatus: 'Processing',
    moderationState: 'Awaiting review',
    editorialClassification: editorialClass,
    privacyClassification: privacy,
    isConfidentialEvidence: isConfidential,
    attributionCreator: req.attributionCreator,
    attributionOrg: req.attributionOrg,
    attributionText: req.attributionText,
    sourceUrl: canonicalUrl,
    consentConfirmed: req.consentConfirmed,
    licenseCode: req.licenseCode || 'CC-BY-4.0',
    tags: req.tags || [],
    codecInfo: validation.codecInfo,
  });

  queuedPayloads.set(jobId, { req, assetId, attempts: 0 });

  // Stage 3 — Asynchronous Media Processing & Enrichment with retry + DLQ support
  return executeProcessingStageWithRetries(jobId, opts);
}

export async function executeProcessingStageWithRetries(
  jobId: string,
  opts: { skipAsyncDelay?: boolean } = {}
): Promise<IngestionResult> {
  const entry = queuedPayloads.get(jobId);
  if (!entry) {
    throw new Error(`Ingestion job ${jobId} payload not found in worker queue.`);
  }
  const { req, assetId } = entry;
  const startedAt = Date.now();
  const maxAttempts = 3;

  while (entry.attempts < maxAttempts) {
    entry.attempts += 1;
    try {
      if (req.simulateTransientFailure && entry.attempts <= maxAttempts) {
        throw new Error('Simulated media transcode worker timeout (transient worker fault).');
      }

      const validation = validateIncomingMediaBuffer({
        buffer: req.buffer,
        declaredMime: req.declaredMime,
        filename: req.filename,
        sourceUrl: req.sourceUrl,
        attributionText: req.attributionText,
        consentConfirmed: req.consentConfirmed,
      });

      const isConfidential = Boolean(
        req.isConfidentialEvidence || req.privacyClassification === 'Confidential'
      );
      const quarantineRef = `quarantine/${assetId}_${req.filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const originalBuf = readObjectBuffer(quarantineRef) || req.buffer;
      const promotedRef = moveQuarantinedToOriginals(
        quarantineRef,
        assetId,
        validation.sanitizedFilename,
        isConfidential
      );

      const derivatives = isConfidential
        ? []
        : generateProcessingDerivatives({
            assetId,
            title: req.title,
            mediaType: validation.mediaType,
            originalRef: promotedRef,
            originalMime: validation.verifiedMime,
            originalSize: originalBuf.length,
            width: validation.width,
            height: validation.height,
            durationSec: validation.durationSec,
            signedRequired: req.privacyClassification === 'Restricted',
            cacheEpoch: 1,
            sourceBuffer: originalBuf,
          });

      const nextStatus: MediaLifecycleStatus = isConfidential ? 'Restricted' : 'Awaiting review';
      const transcriptText =
        !isConfidential && (validation.mediaType === 'audio' || validation.mediaType === 'video')
          ? `${req.title}. ${req.description}`.slice(0, 600)
          : undefined;
      const captionCues =
        !isConfidential && validation.mediaType === 'video'
          ? [
              { startSec: 0, endSec: 8, line: req.title.slice(0, 90) },
              { startSec: 8, endSec: 20, line: req.description.slice(0, 90) || 'Verified media briefing' },
            ]
          : undefined;

      await finalizeProcessedAssetRepo({
        assetId,
        storageRef: promotedRef,
        nextStatus,
        signedUrlRequired: isConfidential || req.privacyClassification === 'Restricted',
        derivatives,
        transcriptText,
        transcriptSegments: transcriptText
          ? [{ startSec: 0, endSec: validation.durationSec || 15, text: transcriptText }]
          : undefined,
        captionCues,
        searchDocument: `${req.title} ${req.description} ${validation.sanitizedFilename}`.toLowerCase(),
      });

      const elapsed = Date.now() - startedAt;
      await upsertIngestionJobRepo({
        id: jobId,
        assetId,
        sourceId: req.sourceId,
        idempotencyKey: req.idempotencyKey || jobId,
        ingestionChannel: req.ingestionChannel,
        stage: 'Stage 4 — Awaiting Editorial Review',
        status: 'awaiting_review',
        attempts: entry.attempts,
        deadLettered: false,
        processingTimeMs: elapsed,
      });

      const result: IngestionResult = {
        jobId,
        assetId,
        duplicate: false,
        duplicateOfAssetId: null,
        status: nextStatus,
        quarantined: false,
        processingTimeMs: elapsed,
      };
      if (req.idempotencyKey) {
        processedIdempotencyCache.set(req.idempotencyKey, result);
      }
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Worker processing error';
      const isFinalAttempt = entry.attempts >= maxAttempts;

      await upsertIngestionJobRepo({
        id: jobId,
        assetId,
        sourceId: req.sourceId,
        idempotencyKey: req.idempotencyKey || jobId,
        ingestionChannel: req.ingestionChannel,
        stage: 'Stage 3 — Media Processing',
        status: isFinalAttempt ? 'failed' : 'retrying',
        attempts: entry.attempts,
        deadLettered: isFinalAttempt,
        processingTimeMs: Date.now() - startedAt,
        errorMessage: msg,
      });

      await recordProcessingErrorRepo({
        jobId,
        assetId,
        stage: 'Stage 3 — Media Processing',
        errorCode: isFinalAttempt ? 'DLQ_MAX_RETRIES_EXCEEDED' : 'TRANSIENT_WORKER_RETRY',
        errorMessage: msg,
        retryable: !isFinalAttempt,
        deadLettered: isFinalAttempt,
      });

      if (!isFinalAttempt && !opts.skipAsyncDelay) {
        await new Promise((resolve) => setTimeout(resolve, computeBackoffDelayMs(entry.attempts)));
      }
    }
  }

  return {
    jobId,
    assetId,
    duplicate: false,
    duplicateOfAssetId: null,
    status: 'Quarantined',
    quarantined: true,
    errorCode: 'DLQ_MAX_RETRIES_EXCEEDED',
    errorMessage: 'Job moved to Dead Letter Queue after 3 failed processing attempts.',
    processingTimeMs: Date.now() - startedAt,
  };
}

export async function retryDeadLetterJob(jobId: string): Promise<IngestionResult> {
  const entry = queuedPayloads.get(jobId);
  if (!entry) {
    throw new Error('Job payload is no longer buffered in memory for automatic replay; re-submit upload.');
  }
  entry.req.simulateTransientFailure = false;
  entry.attempts = 0;
  return executeProcessingStageWithRetries(jobId, { skipAsyncDelay: true });
}

export function getInMemoryWorkerQueueCount(): number {
  return queuedPayloads.size;
}
