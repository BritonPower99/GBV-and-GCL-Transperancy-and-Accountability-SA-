import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules starts with global default-deny catch-all', () => {
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('firestore.rules enforces PII split collections and verified email checks', () => {
  assert.match(rules, /match \/users\/\{userId\}\/public\/profile/);
  assert.match(rules, /match \/users\/\{userId\}\/private\/info/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
});

test('firestore.rules enforces terminal state lock and bounded engagement counts', () => {
  assert.match(rules, /existing\(\)\.status != 'Resolved'/);
  assert.match(rules, /incoming\(\)\.likesCount <= existing\(\)\.likesCount \+ 1/);
  assert.match(rules, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly/);
});
