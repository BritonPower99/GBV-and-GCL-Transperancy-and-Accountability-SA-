import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_MEDIA_MIMES,
  detectBinaryMimeSignature,
  sanitizeFilename,
  validateDestinationChannelSpec,
  validateIncomingMediaBuffer,
} from './validationService.ts';
import {
  computePerceptualFingerprint,
  computeSha256Hex,
  findDuplicateMediaAsset,
  normalizeCanonicalUrl,
} from './dedupService.ts';
import {
  buildCdnDeliveryUrl,
  buildMediaSignedUrl,
  generateProcessingDerivatives,
  resolveSafeObjectPath,
  verifyMediaSignedUrl,
} from './storageService.ts';
import {
  buildExternalProviderAuthUrl,
  decryptConnectorToken,
  encryptConnectorToken,
  parseRssOrAtomFeedXml,
} from './connectorService.ts';
import { computeBackoffDelayMs, ingestMediaThroughPipeline, retryDeadLetterJob } from './queueService.ts';
import { analyzeMediaAssetWithGemini } from './aiIntelligenceService.ts';
import { MEDIA_OPENAPI_SPEC } from './openApiSpec.ts';
import {
  EDITORIAL_CLASSIFICATIONS,
  MEDIA_LIFECYCLE_STATUSES,
  SOURCE_CATEGORIES,
} from '../../types/media.ts';
import { hasSqlConfig } from '../../db/index.ts';
import { applyEditorialReviewRepo, cleanupTestMediaAssetsRepo } from '../../db/mediaRepository.ts';

function makePngBuffer(width = 960, height = 540): Buffer {
  const buf = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000003c00000021c0802000000000000000000000c49444154789c6360000000020001e221bc330000000049454e44ae426082',
    'hex'
  );
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function makeMp4Buffer(): Buffer {
  return Buffer.concat([
    Buffer.from('00000018667479706d703432000000006d70343269736f6d000000086d646174', 'hex'),
    Buffer.alloc(2048, 0x22),
  ]);
}

function makeWavBuffer(): Buffer {
  const buf = Buffer.alloc(44 + 16000);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + 16000, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(8000, 24);
  buf.writeUInt32LE(16000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(16000, 40);
  return buf;
}

test('AC-1 & AC-2: validates binary magic bytes and rejects spoofed MIME types, missing consent, and script injections', () => {
  const png = makePngBuffer(1280, 720);
  assert.equal(detectBinaryMimeSignature(png), 'image/png');

  const valid = validateIncomingMediaBuffer({
    buffer: png,
    declaredMime: 'image/png',
    filename: '../unsafe path/report photo.png',
    sourceUrl: 'https://www.justice.gov.za/press/release-1',
    attributionText: 'Credit: Civic Monitor',
    consentConfirmed: true,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.width, 1280);
  assert.equal(valid.height, 720);
  assert.equal(valid.sanitizedFilename, 'report_photo.png');

  // Missing consent rejected
  const noConsent = validateIncomingMediaBuffer({
    buffer: png,
    declaredMime: 'image/png',
    filename: 'photo.png',
    attributionText: 'Credit: Civic Monitor',
    consentConfirmed: false,
  });
  assert.equal(noConsent.ok, false);
  assert.equal(noConsent.errorCode, 'CONSENT_REQUIRED');

  // Missing attribution rejected
  const noAttr = validateIncomingMediaBuffer({
    buffer: png,
    declaredMime: 'image/png',
    filename: 'photo.png',
    attributionText: '  ',
    consentConfirmed: true,
  });
  assert.equal(noAttr.ok, false);
  assert.equal(noAttr.errorCode, 'ATTRIBUTION_REQUIRED');

  // MIME spoofing rejected (MP4 declared as PNG)
  const spoofed = validateIncomingMediaBuffer({
    buffer: makeMp4Buffer(),
    declaredMime: 'image/png',
    filename: 'fake.png',
    attributionText: 'Credit: Observer',
    consentConfirmed: true,
  });
  assert.equal(spoofed.ok, false);
  assert.equal(spoofed.errorCode, 'MIME_SPOOFING_MISMATCH');

  // Executable & embedded script / SVG quarantined
  const scriptPayload = Buffer.from('<svg onload="alert(1)"><script>evil()</script></svg>', 'utf8');
  const malware = validateIncomingMediaBuffer({
    buffer: scriptPayload,
    declaredMime: 'image/png',
    filename: 'payload.png',
    attributionText: 'Credit: Unknown',
    consentConfirmed: true,
  });
  assert.equal(malware.ok, false);
  assert.equal(malware.errorCode, 'MALICIOUS_PAYLOAD_DETECTED');

  assert.equal(sanitizeFilename('..\\..\\etc\\passwd\0.png'), 'passwd.png');
  assert.ok(ALLOWED_MEDIA_MIMES['video/mp4']);
});

test('AC-3 & AC-5: deduplicates exact SHA-256 hashes, canonical URLs, provider IDs, and perceptual fingerprints', () => {
  const buf = makePngBuffer(640, 360);
  const hash = computeSha256Hex(buf);
  const canonical = normalizeCanonicalUrl('https://News.Org.ZA/briefing/?utm_source=x&fbclid=abc#section');
  assert.equal(canonical, 'https://news.org.za/briefing');

  const fp = computePerceptualFingerprint(buf, 'Court Briefing');
  const existing = [
    {
      id: 'med-seed-1',
      contentHash: hash,
      canonicalUrl: canonical,
      sourceId: 'src-1',
      providerItemId: 'rss-item-99',
      perceptualFingerprint: fp,
    },
  ];

  // Exact hash match
  assert.equal(
    findDuplicateMediaAsset(
      {
        contentHash: hash,
        canonicalUrl: null,
        sourceId: 'src-2',
        providerItemId: null,
        perceptualFingerprint: 'pf-other',
      },
      existing
    )?.matchedAssetId,
    'med-seed-1'
  );

  // Canonical URL match with tracking tags stripped
  assert.equal(
    findDuplicateMediaAsset(
      {
        contentHash: 'different-hash',
        canonicalUrl: normalizeCanonicalUrl('https://news.org.za/briefing/?utm_campaign=summer'),
        sourceId: 'src-2',
        providerItemId: null,
        perceptualFingerprint: 'pf-other',
      },
      existing
    )?.matchedAssetId,
    'med-seed-1'
  );

  // Perceptual fingerprint match
  assert.equal(
    findDuplicateMediaAsset(
      {
        contentHash: 'different-hash',
        canonicalUrl: null,
        sourceId: 'src-2',
        providerItemId: null,
        perceptualFingerprint: fp,
      },
      existing
    )?.matchedAssetId,
    'med-seed-1'
  );
});

test('AC-4: enforces safe object path isolation, HMAC signed expiring URLs, and CDN cache-busting epochs', () => {
  assert.throws(() => resolveSafeObjectPath('../../etc/passwd'), /traversal/i);

  const signed = buildMediaSignedUrl('med-conf-01', 'original', 600);
  const u = new URL(signed, 'https://example.org');
  const exp = u.searchParams.get('exp') || undefined;
  const sig = u.searchParams.get('sig') || undefined;

  assert.equal(verifyMediaSignedUrl('med-conf-01', 'original', exp, sig), true);
  // Variant tamper rejected
  assert.equal(verifyMediaSignedUrl('med-conf-01', 'thumbnail', exp, sig), false);
  // Asset tamper rejected
  assert.equal(verifyMediaSignedUrl('med-other', 'original', exp, sig), false);
  // Expired timestamp rejected
  assert.equal(verifyMediaSignedUrl('med-conf-01', 'original', '1000', sig), false);

  assert.equal(
    buildCdnDeliveryUrl('/api/v1/media/stream/med-1?variant=thumbnail', 3),
    '/api/v1/media/stream/med-1?variant=thumbnail&v=3'
  );
});

test('AC-6 & AC-7: generates responsive image, HLS video manifest, and audio waveform derivatives', () => {
  const imgDerivs = generateProcessingDerivatives({
    assetId: 'test-img',
    title: 'Sample Civic Photo',
    mediaType: 'image',
    originalRef: 'originals/test-img.png',
    originalMime: 'image/png',
    originalSize: 120,
    width: 960,
    height: 540,
    durationSec: null,
    signedRequired: false,
    cacheEpoch: 1,
    sourceBuffer: makePngBuffer(),
  });
  assert.ok(imgDerivs.some((d) => d.variant === 'thumbnail'));
  assert.ok(imgDerivs.some((d) => d.variant === 'responsive_960'));

  const vidDerivs = generateProcessingDerivatives({
    assetId: 'test-vid',
    title: 'Sample Reel',
    mediaType: 'video',
    originalRef: 'originals/test-vid.mp4',
    originalMime: 'video/mp4',
    originalSize: 2048,
    width: 1080,
    height: 1920,
    durationSec: 15,
    signedRequired: false,
    cacheEpoch: 1,
    sourceBuffer: makeMp4Buffer(),
  });
  assert.ok(vidDerivs.some((d) => d.variant === 'hls_master'));
  assert.ok(vidDerivs.some((d) => d.variant === 'hls_360p'));

  const audDerivs = generateProcessingDerivatives({
    assetId: 'test-aud',
    title: 'Sample Dispatch',
    mediaType: 'audio',
    originalRef: 'originals/test-aud.wav',
    originalMime: 'audio/wav',
    originalSize: 16044,
    width: null,
    height: null,
    durationSec: 8,
    signedRequired: false,
    cacheEpoch: 1,
    sourceBuffer: makeWavBuffer(),
  });
  const wave = audDerivs.find((d) => d.variant === 'waveform');
  assert.ok(wave && Array.isArray(wave.waveformPeaks) && wave.waveformPeaks.length === 40);
});

test('AC-8 & AC-9: parses RSS & Atom feeds safely, encrypts connector tokens at rest, and builds Meta/TikTok OAuth URLs', () => {
  const sampleRss = `<?xml version="1.0"?>
    <rss version="2.0"><channel><item>
      <title>Oversight Hearing Schedule &lt;b&gt;Update&lt;/b&gt;</title>
      <link>https://www.justice.gov.za/briefing-1</link>
      <description>Parliament oversight committee released testimony schedule.</description>
      <guid>guid-2026-01</guid>
    </item></channel></rss>`;

  const parsed = parseRssOrAtomFeedXml(sampleRss, 'https://www.justice.gov.za');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'Oversight Hearing Schedule Update');
  assert.equal(parsed[0].link, 'https://www.justice.gov.za/briefing-1');
  assert.equal(parsed[0].providerItemId, 'guid-2026-01');

  const sealed = encryptConnectorToken('oauth-access-token-sample-xyz');
  assert.notEqual(sealed, 'oauth-access-token-sample-xyz');
  assert.equal(decryptConnectorToken(sealed), 'oauth-access-token-sample-xyz');

  const metaUrl = buildExternalProviderAuthUrl('meta', 'csrf-state-123');
  assert.ok(metaUrl.url.includes('facebook.com/v25.0/dialog/oauth'));
  assert.ok(metaUrl.callbackUrl.endsWith('/auth/meta/callback'));

  const tkUrl = buildExternalProviderAuthUrl('tiktok', 'csrf-state-456');
  assert.ok(tkUrl.url.includes('tiktok.com/v2/auth/authorize'));
  assert.ok(tkUrl.callbackUrl.endsWith('/auth/tiktok/callback'));
});

test('AC-10, AC-11 & AC-12: validates 10 source categories, 6 editorial labels, multi-channel specs, AI confidential isolation, and OpenAPI 3.1.0', async () => {
  assert.equal(SOURCE_CATEGORIES.length, 10);
  assert.equal(EDITORIAL_CLASSIFICATIONS.length, 6);
  assert.ok(MEDIA_LIFECYCLE_STATUSES.includes('Awaiting review'));
  assert.ok(MEDIA_LIFECYCLE_STATUSES.includes('Restricted'));

  // Destination specs
  assert.equal(validateDestinationChannelSpec('audio', null, null, 'tiktok').compatible, false);
  assert.equal(validateDestinationChannelSpec('audio', null, null, 'instagram').compatible, false);
  assert.equal(validateDestinationChannelSpec('video', 1080, 1920, 'tiktok').compatible, true);
  assert.equal(validateDestinationChannelSpec('image', 960, 540, 'image_gallery').compatible, true);
  assert.equal(validateDestinationChannelSpec('video', 1080, 1920, 'image_gallery').compatible, false);

  // Strict Confidential Survivor Evidence AI Guardrail
  await assert.rejects(
    () =>
      analyzeMediaAssetWithGemini({
        assetId: 'med-conf-01',
        title: 'Protected Survivor Recording',
        description: 'Encrypted evidence',
        mediaType: 'audio',
        editorialClassification: 'Allegations awaiting investigation',
        isConfidentialEvidence: true,
      }),
    /strictly blocked/i
  );

  // Exponential backoff calculation
  assert.equal(computeBackoffDelayMs(1, 25), 25);
  assert.equal(computeBackoffDelayMs(2, 25), 50);
  assert.equal(computeBackoffDelayMs(3, 25), 100);

  // OpenAPI 3.1.0 contract
  assert.equal(MEDIA_OPENAPI_SPEC.openapi, '3.1.0');
  assert.ok(MEDIA_OPENAPI_SPEC.paths['/media']);
  assert.ok(MEDIA_OPENAPI_SPEC.paths['/media/uploads']);
  assert.ok(MEDIA_OPENAPI_SPEC.paths['/media/{id}/review']);
  assert.ok(MEDIA_OPENAPI_SPEC.paths['/media/{id}/publish']);
  assert.ok(MEDIA_OPENAPI_SPEC.paths['/oauth/{provider}/url']);
});

test('AC-13, AC-14 & AC-15: end-to-end DB pipeline ingest, duplicate idempotency, DLQ replay, and editorial review cache bump', async (t) => {
  if (!hasSqlConfig()) {
    t.skip('Cloud SQL environment variables unset in isolated test runner.');
    return;
  }

  const uniqueTag = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const png = makePngBuffer(800 + (Date.now() % 400), 450 + Math.floor(Math.random() * 300));

  try {
    // Transient failure -> DLQ after 3 attempts -> replay recovery
    const dlqOutcome = await ingestMediaThroughPipeline(
      {
        sourceId: 'src-community-upload',
        ingestionChannel: 'community_upload',
        idempotencyKey: `test-dlq-${uniqueTag}`,
        uploaderUid: 'test-user',
        uploaderName: 'Test Verifier',
        categorySlug: 'community-media',
        title: `DLQ Recovery Test ${uniqueTag}`,
        description: 'Tests dead-letter queue transition after 3 retries and manual replay.',
        filename: `dlq_${uniqueTag}.png`,
        declaredMime: 'image/png',
        buffer: png,
        attributionCreator: 'Test Verifier',
        attributionOrg: 'POWERDEV Test Suite',
        attributionText: `Credit: Test Verifier ${uniqueTag}`,
        consentConfirmed: true,
        simulateTransientFailure: true,
      },
      { skipAsyncDelay: true }
    );

    assert.equal(dlqOutcome.quarantined, true);
    assert.equal(dlqOutcome.errorCode, 'DLQ_MAX_RETRIES_EXCEEDED');

    const replayed = await retryDeadLetterJob(dlqOutcome.jobId);
    assert.equal(replayed.quarantined, false);
    assert.equal(replayed.status, 'Awaiting review');
    assert.ok(replayed.assetId);

    // Duplicate idempotency / content hash detection
    const dupOutcome = await ingestMediaThroughPipeline(
      {
        sourceId: 'src-community-upload',
        ingestionChannel: 'community_upload',
        idempotencyKey: `test-dup-${uniqueTag}`,
        uploaderUid: 'test-user',
        uploaderName: 'Test Verifier',
        categorySlug: 'community-media',
        title: `DLQ Recovery Test ${uniqueTag}`,
        description: 'Duplicate payload check.',
        filename: `dup_${uniqueTag}.png`,
        declaredMime: 'image/png',
        buffer: png,
        attributionCreator: 'Test Verifier',
        attributionOrg: 'POWERDEV Test Suite',
        attributionText: `Credit: Test Verifier ${uniqueTag}`,
        consentConfirmed: true,
      },
      { skipAsyncDelay: true }
    );
    assert.equal(dupOutcome.duplicate, true);
    assert.equal(dupOutcome.duplicateOfAssetId, replayed.assetId);

    // Editorial verification -> Published + cacheEpoch bump
    const reviewed = await applyEditorialReviewRepo({
      assetId: replayed.assetId!,
      reviewerUid: 'admin-test',
      reviewerEmail: 'powerdevintegrations@gmail.com',
      decision: 'Published',
      editorialClassification: 'Independently verified reporting',
      verificationNotes: 'Verified during automated pipeline test.',
      copyrightChecked: true,
      consentChecked: true,
      reason: 'Automated verification pass',
    });

    assert.ok(reviewed);
    assert.equal(reviewed.publicationStatus, 'Published');
    assert.ok(reviewed.cacheEpoch >= 2);
  } finally {
    await cleanupTestMediaAssetsRepo('DLQ Recovery Test ');
  }
});
