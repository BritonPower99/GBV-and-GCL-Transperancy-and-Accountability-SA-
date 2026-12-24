import test from 'node:test';
import assert from 'node:assert/strict';
import {
  derivePipelineStage,
  evaluateWorkflowEscalation,
  extractDailymotionEmbedUrl,
  isSafeExternalHttpUrl,
  isValidEmailAddress,
  normalizeEmail,
} from './validation';

test('isSafeExternalHttpUrl allows public https links and blocks unsafe protocols or SSRF hosts', () => {
  assert.equal(isSafeExternalHttpUrl('https://www.dailymotion.com/video/x8abcde'), true);
  assert.equal(isSafeExternalHttpUrl('https://www.gov.za/documents/acts'), true);
  assert.equal(isSafeExternalHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalHttpUrl('data:text/html,<script>1</script>'), false);
  assert.equal(isSafeExternalHttpUrl('http://127.0.0.1:3000/secret'), false);
  assert.equal(isSafeExternalHttpUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeExternalHttpUrl('http://192.168.1.10/admin'), false);
  assert.equal(isSafeExternalHttpUrl('http://localhost/internal'), false);
});

test('extractDailymotionEmbedUrl parses dailymotion.com and dai.ly video IDs safely', () => {
  assert.equal(
    extractDailymotionEmbedUrl('https://www.dailymotion.com/video/x90abcd'),
    'https://geo.dailymotion.com/player.html?video=x90abcd'
  );
  assert.equal(
    extractDailymotionEmbedUrl('https://dai.ly/x8xyz12'),
    'https://geo.dailymotion.com/player.html?video=x8xyz12'
  );
  assert.equal(extractDailymotionEmbedUrl('https://example.com/video/x8xyz12'), null);
});

test('derivePipelineStage maps report statuses consistently', () => {
  assert.equal(derivePipelineStage('Submitted'), 'Submitted');
  assert.equal(derivePipelineStage('Under Review'), 'Under Review');
  assert.equal(derivePipelineStage('Under Review', 'Documentation'), 'Documentation');
  assert.equal(derivePipelineStage('Escalated'), 'Referred');
  assert.equal(derivePipelineStage('Escalated', 'Requested'), 'Requested');
  assert.equal(derivePipelineStage('Resolved'), 'Resolved');
});

test('email validation and immediate urgency workflow helpers', () => {
  assert.equal(normalizeEmail(' Admin@Org.ZA '), 'admin@org.za');
  assert.equal(isValidEmailAddress('powerdevintegrations@gmail.com'), true);
  assert.equal(isValidEmailAddress('not-an-email'), false);
  assert.equal(
    evaluateWorkflowEscalation({ urgency: 'Immediate Safety Risk', category: 'Gender-Based Violence (GBV)' }),
    true
  );
  assert.equal(
    evaluateWorkflowEscalation({ urgency: 'Standard', category: 'Public Service Neglect' }),
    false
  );
});
