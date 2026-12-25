import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateOnDeviceConversationRisk,
  parseRawTranscriptToTurns,
  redactSensitivePii,
  SCAM_SCENARIO_PRESETS,
} from './scamShieldLocal';

test('Benign civic helpdesk dialogue passes Stage 1 locally with zero escalation', () => {
  const benign = SCAM_SCENARIO_PRESETS.find((p) => p.id === 'benign-civic-help')!;
  const result = evaluateOnDeviceConversationRisk(benign.turns);

  assert.equal(result.severity, 'Clear');
  assert.equal(result.shouldEscalateToStage2, false);
  assert.equal(result.networkBytesTransmitted, 0);
  assert.equal(result.turnFlags.length, 0);
});

test('Multi-turn SAPS docket impersonation triggers High Risk and multi-turn escalation', () => {
  const saps = SCAM_SCENARIO_PRESETS.find((p) => p.id === 'saps-docket-impersonation')!;
  const result = evaluateOnDeviceConversationRisk(saps.turns);

  assert.equal(result.severity, 'High Risk');
  assert.equal(result.shouldEscalateToStage2, true);
  assert.equal(result.multiTurnEscalationDetected, true);
  assert.ok(result.axesTriggered.includes('Authority Impersonation'));
  assert.ok(result.axesTriggered.includes('Manufactured Urgency & Secrecy'));
  assert.ok(result.axesTriggered.includes('Financial & Credential Harvesting'));
  assert.ok(result.riskScore >= 70);
});

test('Fake GBV shelter fee flags GBV category and High Risk', () => {
  const gbv = SCAM_SCENARIO_PRESETS.find((p) => p.id === 'gbv-shelter-fee')!;
  const result = evaluateOnDeviceConversationRisk(gbv.turns);

  assert.equal(result.severity, 'High Risk');
  assert.equal(result.recommendedCategory, 'Gender-Based Violence (GBV)');
  assert.equal(result.recommendedUrgency, 'Immediate Safety Risk');
});

test('Tender clearance bribe flags Government Corruption category', () => {
  const gcl = SCAM_SCENARIO_PRESETS.find((p) => p.id === 'gcl-tender-bribe')!;
  const result = evaluateOnDeviceConversationRisk(gcl.turns);

  assert.equal(result.severity, 'High Risk');
  assert.equal(result.recommendedCategory, 'Government Corruption');
  assert.ok(result.axesTriggered.includes('Coercion & Extortion'));
});

test('PII redactor masks SA IDs, personal phone numbers, emails, and OTPs while preserving public hotlines', () => {
  const input =
    'Call me on +27 82 555 0194 or email help@scam-test.org with ID 8904125109084 and OTP: 482910. Official GBV helpline is 0800 428 428.';
  const { redacted, counts } = redactSensitivePii(input);

  assert.equal(counts.saIdNumbers, 1);
  assert.equal(counts.phoneNumbers, 1);
  assert.equal(counts.emails, 1);
  assert.equal(counts.financialRefs, 1);
  assert.ok(redacted.includes('[REDACTED_SA_ID]'));
  assert.ok(redacted.includes('[REDACTED_PHONE]'));
  assert.ok(redacted.includes('[REDACTED_EMAIL]'));
  assert.ok(redacted.includes('0800 428 428'));
});

test('parseRawTranscriptToTurns extracts timestamps and speakers accurately', () => {
  const parsed = parseRawTranscriptToTurns(
    '[09:10] Caller: Hello I am Detective Nkosi\n[09:12] You: Which station?'
  );
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].timestamp, '09:10');
  assert.equal(parsed[0].sender, 'Caller');
  assert.equal(parsed[1].sender, 'You');
});
