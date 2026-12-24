import test from 'node:test';
import assert from 'node:assert/strict';

process.env['SOCIAL_GATEWAY_EPHEMERAL'] = '1';

import { runAdaptiveFourStageNlpPipeline } from './nlpNormalizerService';
import {
  consumePlatformQuota,
  executeSocialMcpTool,
  exportSocialArchive,
  getCachedOrCompute,
  invalidateGatewayCache,
  resetQuotaWindowForTesting,
  submitUnifiedPublishingJob,
} from './gatewayService';
import {
  consumeBrowserBoundOAuthState,
  createBrowserBoundOAuthState,
  renderSocialOAuthCallbackHtml,
} from './oauthHelpers';
import { MEDIA_OPENAPI_SPEC } from '../media/openApiSpec';

test('Adaptive 4-Stage NLP pipeline strips URLs, detects slang gate, and extracts SA entities', () => {
  const slangResult = runAdaptiveFourStageNlpPipeline({
    rawText:
      'Eish Mzansi! Urgent Gauteng report on PRECCA & Domestic Violence Act at https://example.com/docket #EndGBV @SA_CivicWatch',
    platform: 'tiktok',
  });

  assert.equal(slangResult.stage2Preprocessing.slangGateTriggered, true);
  assert.equal(slangResult.stage2Preprocessing.selectedModelPath, 'Domain-Adapted RoBERTa');
  assert.deepEqual(slangResult.stage2Preprocessing.strippedUrls, ['https://example.com/docket']);
  assert.equal(slangResult.stage2Preprocessing.regexNormalizedText.includes('https://'), false);
  assert.ok(slangResult.stage3Extraction.hashtags.includes('#EndGBV'));
  assert.ok(slangResult.stage3Extraction.mentions.includes('@SA_CivicWatch'));
  assert.ok(
    slangResult.stage3Extraction.entities.some(
      (e) => e.text === 'Gauteng' && e.category === 'Location'
    )
  );
  assert.ok(
    slangResult.stage3Extraction.entities.some(
      (e) => e.text === 'PRECCA' && e.category === 'Statute'
    )
  );
  assert.equal(slangResult.stage4CanonicalPost.provider, 'tiktok');
});

test('Adaptive 4-Stage NLP routes clean institutional posts to Standard Low-Overhead NLP', () => {
  const cleanResult = runAdaptiveFourStageNlpPipeline({
    rawText:
      'Auditor-General published verified transparency audit in Pretoria under POPIA and PFMA.',
    platform: 'linkedin',
  });

  assert.equal(cleanResult.stage2Preprocessing.slangGateTriggered, false);
  assert.equal(cleanResult.stage2Preprocessing.selectedModelPath, 'Standard Low-Overhead NLP');
  assert.equal(cleanResult.stage4CanonicalPost.sentiment, 'Constructive');
});

test('TTL Gateway Cache returns cacheHit on subsequent call and clears on invalidation', () => {
  invalidateGatewayCache('test:');
  const first = getCachedOrCompute('test:feed', 10_000, () => ({ count: 42 }));
  const second = getCachedOrCompute('test:feed', 10_000, () => ({ count: 99 }));

  assert.equal(first.cacheHit, false);
  assert.equal(second.cacheHit, true);
  assert.equal(second.data.count, 42);

  invalidateGatewayCache('test:');
  const third = getCachedOrCompute('test:feed', 10_000, () => ({ count: 77 }));
  assert.equal(third.cacheHit, false);
  assert.equal(third.data.count, 77);
});

test('Rate Governance enforces LinkedIn 10 organic shares/day cap and triggers HTTP 429', () => {
  resetQuotaWindowForTesting('linkedin');
  // Initial dailyPostsUsed is 1, max is 10 -> 9 more allowed
  for (let i = 0; i < 9; i += 1) {
    const res = consumePlatformQuota('linkedin', { isPublish: true });
    assert.equal(res.allowed, true);
  }
  const blocked = consumePlatformQuota('linkedin', { isPublish: true });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.quota.http429Count >= 1, true);
  resetQuotaWindowForTesting('linkedin');
});

test('Unified Publishing enforces clientRequestId idempotency', async () => {
  const reqId = `test-idemp-${Date.now()}`;
  const first = await submitUnifiedPublishingJob({
    clientRequestId: reqId,
    platforms: ['powerdev_feed'],
    caption: 'Verified transparency digest update #TransparencySA',
  });
  const second = await submitUnifiedPublishingJob({
    clientRequestId: reqId,
    platforms: ['powerdev_feed'],
    caption: 'Duplicate retry payload #TransparencySA',
  });

  assert.equal(first.deduplicated, false);
  assert.equal(second.deduplicated, true);
  assert.equal(second.job.id, first.job.id);
});

test('Open Format Export emits valid CSV & JSON payloads and MCP tools execute cleanly', async () => {
  const csv = exportSocialArchive('csv');
  assert.ok(csv.mimeType.includes('text/csv'));
  assert.ok(csv.body.startsWith('id,provider,authorHandle'));

  const json = exportSocialArchive('json');
  const parsed = JSON.parse(json.body) as { vendorLockInFree: boolean; posts: unknown[] };
  assert.equal(parsed.vendorLockInFree, true);
  assert.ok(Array.isArray(parsed.posts) && parsed.posts.length > 0);

  const mcpRes = await executeSocialMcpTool('check_platform_rate_limits', {});
  assert.equal(mcpRes.tool, 'check_platform_rate_limits');
});

test('Browser-bound OAuth CSRF state nonce, PKCE S256, and callback HTML sanitization', () => {
  const created = createBrowserBoundOAuthState('x', { usePkce: true });
  assert.ok(created.codeVerifier && created.codeChallenge);

  // Wrong cookie nonce fails
  const bad = consumeBrowserBoundOAuthState('x', created.state, 'tampered-nonce');
  assert.equal(bad.valid, false);

  // Replay fails because state is single-use
  const replay = consumeBrowserBoundOAuthState('x', created.state, created.nonce);
  assert.equal(replay.valid, false);

  // Valid fresh flow succeeds once
  const fresh = createBrowserBoundOAuthState('meta', { metaAuthPath: 'instagram_login' });
  const ok = consumeBrowserBoundOAuthState('meta', fresh.state, fresh.nonce);
  assert.equal(ok.valid, true);
  assert.equal(ok.metaAuthPath, 'instagram_login');

  const html = renderSocialOAuthCallbackHtml('x', true, '@civic_handle');
  assert.ok(html.includes('window.location.origin'));
  assert.ok(!html.includes("'*'"));
});

test('OpenAPI 3.1.0 contract includes Social Integration & AFEA paths', () => {
  assert.equal(MEDIA_OPENAPI_SPEC.openapi, '3.1.0');
  const paths = MEDIA_OPENAPI_SPEC.paths as Record<string, unknown>;
  assert.ok(paths['/social/feed']);
  assert.ok(paths['/social/publishing/jobs']);
  assert.ok(paths['/social/governance']);
  assert.ok(paths['/social/export']);
  assert.ok(paths['/social/mcp/manifest']);
});
