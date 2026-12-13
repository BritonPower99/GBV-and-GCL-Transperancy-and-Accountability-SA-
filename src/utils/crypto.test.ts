import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeZkCommitment,
  decryptZeroKnowledgePayload,
  encryptZeroKnowledgePayload,
  generateTrackingCode,
  generateZkPassphrase,
} from './crypto';

test('generateTrackingCode and generateZkPassphrase produce expected formats', () => {
  const code = generateTrackingCode();
  const pass = generateZkPassphrase();
  assert.match(code, /^ANON-[A-Z0-9]{6}$/);
  assert.match(pass, /^ZK-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});

test('encryptZeroKnowledgePayload and decryptZeroKnowledgePayload round-trip cleanly', async () => {
  const passphrase = generateZkPassphrase();
  const secretReport = {
    description: 'Municipal procurement invoice altered after tender close.',
    involvedEntity: 'Regional Supply Office',
    evidenceNotes: 'Voucher #8841 archived off-site.',
  };

  const encrypted = await encryptZeroKnowledgePayload(secretReport, passphrase);
  assert.equal(encrypted.algorithm, 'AES-GCM-256');
  assert.equal(encrypted.ciphertextB64.includes('procurement'), false);

  const decrypted = await decryptZeroKnowledgePayload<typeof secretReport>(encrypted, passphrase);
  assert.deepEqual(decrypted, secretReport);
});

test('decryptZeroKnowledgePayload rejects wrong passphrase', async () => {
  const passphrase = generateZkPassphrase();
  const wrongPassphrase = generateZkPassphrase();
  const encrypted = await encryptZeroKnowledgePayload({ description: 'Confidential GBV shelter intake' }, passphrase);

  await assert.rejects(() => decryptZeroKnowledgePayload(encrypted, wrongPassphrase));
});

test('computeZkCommitment is deterministic and case-insensitive on tracking code', async () => {
  const pass = 'ZK-ABCD-EFGH-JKLM-NPQR';
  const c1 = await computeZkCommitment('anon-9x4k2p', pass);
  const c2 = await computeZkCommitment('ANON-9X4K2P', pass);
  const c3 = await computeZkCommitment('ANON-9X4K2P', 'ZK-WRONG-KEY');

  assert.equal(c1.length, 64);
  assert.equal(c1, c2);
  assert.notEqual(c1, c3);
});
