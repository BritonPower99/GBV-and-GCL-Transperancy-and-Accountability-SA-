import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAccountabilityMetrics, computeMedian, filterReports } from './metrics';
import type { IncidentReport } from '../types/civic';

const SAMPLE_REPORTS: IncidentReport[] = [
  {
    id: 'r1',
    trackingCode: 'ANON-111AAA',
    zkCommitment: 'abc1',
    isAnonymous: true,
    isZeroKnowledge: true,
    category: 'Gender-Based Violence (GBV)',
    urgency: 'Immediate Safety Risk',
    province: 'Gauteng',
    municipality: 'Johannesburg',
    title: 'Clinic referral delay',
    publicSummary: 'Anonymous intake filed for delayed Thuthuzela referral.',
    status: 'Resolved',
    pipelineStage: 'Resolved',
    factTier: 'Verified Official Finding',
    responseHours: 6,
    followUpNotes: [],
    createdAt: '2026-12-12T08:00:00.000Z',
    updatedAt: '2026-12-12T14:00:00.000Z',
  },
  {
    id: 'r2',
    trackingCode: 'ANON-222BBB',
    zkCommitment: 'abc2',
    isAnonymous: true,
    isZeroKnowledge: true,
    category: 'Government Corruption',
    urgency: 'High Priority',
    province: 'KwaZulu-Natal',
    municipality: 'eThekwini',
    title: 'Water tanker tender irregularity',
    publicSummary: 'Procurement discrepancy flagged by community observers.',
    status: 'Escalated',
    pipelineStage: 'Referred',
    factTier: 'Under Investigation',
    responseHours: 36,
    followUpNotes: [],
    createdAt: '2026-12-13T09:00:00.000Z',
    updatedAt: '2026-12-13T10:00:00.000Z',
  },
  {
    id: 'r3',
    trackingCode: 'ANON-333CCC',
    zkCommitment: 'abc3',
    isAnonymous: false,
    isZeroKnowledge: false,
    category: 'Lawlessness & Misconduct',
    urgency: 'Standard',
    province: 'Gauteng',
    municipality: 'Tshwane',
    title: 'Station docket mismanagement',
    publicSummary: 'Case docket unlogged for 9 days.',
    status: 'Submitted',
    pipelineStage: 'Submitted',
    factTier: 'Allegation (Unverified)',
    responseHours: null,
    followUpNotes: [],
    createdAt: '2026-12-13T11:00:00.000Z',
    updatedAt: '2026-12-13T11:00:00.000Z',
  },
];

test('computeMedian handles even, odd, and empty arrays', () => {
  assert.equal(computeMedian([]), 0);
  assert.equal(computeMedian([10, 4, 8]), 8);
  assert.equal(computeMedian([6, 36]), 21);
});

test('computeAccountabilityMetrics aggregates totals, resolution rate, and response times accurately', () => {
  const metrics = computeAccountabilityMetrics(SAMPLE_REPORTS, new Date('2026-12-13T15:00:00.000Z'));
  assert.equal(metrics.totalReports, 3);
  assert.equal(metrics.resolvedCount, 1);
  assert.equal(metrics.activeCount, 2);
  assert.equal(metrics.escalatedCount, 1);
  assert.equal(metrics.anonymousCount, 2);
  assert.equal(metrics.resolutionRatePct, 33.3);
  assert.equal(metrics.avgResponseHours, 21);
  assert.equal(metrics.medianResponseHours, 21);

  const gauteng = metrics.byProvince.find((p) => p.province === 'Gauteng');
  assert.equal(gauteng?.total, 2);
  assert.equal(gauteng?.resolved, 1);

  const lastDay = metrics.dailySeries[metrics.dailySeries.length - 1];
  assert.equal(lastDay.date, '2026-12-13');
  assert.equal(lastDay.reported, 2);
});

test('filterReports filters by province, category, status, and search query', () => {
  assert.equal(filterReports(SAMPLE_REPORTS, { province: 'Gauteng' }).length, 2);
  assert.equal(filterReports(SAMPLE_REPORTS, { status: 'Escalated' }).length, 1);
  assert.equal(filterReports(SAMPLE_REPORTS, { search: 'ANON-222BBB' }).length, 1);
  assert.equal(filterReports(SAMPLE_REPORTS, { search: 'nonexistent' }).length, 0);
});
