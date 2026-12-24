import crypto from 'node:crypto';
import type {
  AdaptiveNlpStageResult,
  CanonicalSocialPost,
} from '../../types/social.ts';

const SLANG_LEXICON = new Set([
  'eish',
  'yoh',
  'haibo',
  'mzansi',
  'bruh',
  'fam',
  'chommie',
  'lekker',
  'tjo',
  'tsotsi',
  'smh',
  'fr',
  'ngl',
  'idk',
  'imo',
  'af',
  'wtf',
  'omg',
  'lol',
  'vibe',
  'receipts',
  'sus',
  'cap',
]);

const SA_LOCATIONS = [
  'Gauteng',
  'Western Cape',
  'KwaZulu-Natal',
  'Eastern Cape',
  'Free State',
  'Limpopo',
  'Mpumalanga',
  'North West',
  'Northern Cape',
  'Johannesburg',
  'Cape Town',
  'Pretoria',
  'Tshwane',
  'Durban',
  'eThekwini',
  'Gqeberha',
  'Bloemfontein',
  'Polokwane',
  'South Africa',
];

const STATUTES = [
  'PRECCA',
  'POPIA',
  'PAIA',
  'PFMA',
  'MFMA',
  'Domestic Violence Act',
  'Criminal Law Amendment',
  'Protection from Harassment Act',
  'GBVF Act',
];

const INSTITUTIONS = [
  'SAPS',
  'NPA',
  'SIU',
  'IPID',
  'Public Protector',
  'Auditor-General',
  'AGSA',
  'Thuthuzela Care Centre',
  'CGE',
  'DoJ',
  'SARS',
  'PowerDevIntegrations',
];

const URGENT_TERMS = [
  'emergency',
  'urgent',
  'danger',
  'assault',
  'shelter',
  'violence',
  'bribe',
  'embezzlement',
  'kickback',
  'fraud',
  'intimidat',
  'threat',
  'cover-up',
];

const CONSTRUCTIVE_TERMS = [
  'verified',
  'resolved',
  'published',
  'support',
  'legal aid',
  'audit',
  'accountability',
  'transparency',
  'hotline',
  'clinic',
];

export function runAdaptiveFourStageNlpPipeline(input: {
  rawText: string;
  platform: CanonicalSocialPost['provider'];
  authorHandle?: string;
  authorDisplayName?: string;
  externalPostId?: string;
  permalink?: string;
  mediaType?: CanonicalSocialPost['mediaType'];
  mediaUrl?: string | null;
  thumbnailUrl?: string | null;
  likesCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  publishedAt?: string;
  rateLimitFallbackUsed?: boolean;
  sourceOrigin?: CanonicalSocialPost['sourceOrigin'];
}): AdaptiveNlpStageResult {
  const started = Date.now();
  const original = String(input.rawText || '').trim();

  // Stage 1 — Data Collection & Asynchronous Buffering envelope
  const bufferedQueueId = `buf-${crypto.createHash('sha1').update(`${input.platform}:${original}`).digest('hex').slice(0, 10)}`;

  // Stage 2 — Lightweight Regex Filter + Slang Detection Gate
  const urlMatches = original.match(/https?:\/\/[^\s)]+/gi) || [];
  const regexNormalizedText = original
    .replace(/https?:\/\/[^\s)]+/gi, '')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = regexNormalizedText
    .toLowerCase()
    .replace(/[^a-z0-9\s@#_-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const slangTokensFound = Array.from(new Set(words.filter((w) => SLANG_LEXICON.has(w))));
  const elongatedOrCaps = /([a-z])\1{2,}|!{2,}|\?{2,}/.test(regexNormalizedText);
  const slangGateTriggered = slangTokensFound.length > 0 || elongatedOrCaps;

  const selectedModelPath: AdaptiveNlpStageResult['stage2Preprocessing']['selectedModelPath'] =
    slangGateTriggered ? 'Domain-Adapted RoBERTa' : 'Standard Low-Overhead NLP';

  // Stage 3 — Domain-Specific NER & Marker Decomposition (#hashtags, @mentions, entities)
  const hashtags = Array.from(
    new Set((regexNormalizedText.match(/#[a-zA-Z0-9_]{2,40}/g) || []).map((t) => t))
  );
  const mentions = Array.from(
    new Set((regexNormalizedText.match(/@[a-zA-Z0-9_.]{2,40}/g) || []).map((m) => m))
  );

  const entities: AdaptiveNlpStageResult['stage3Extraction']['entities'] = [];
  const lower = regexNormalizedText.toLowerCase();

  for (const loc of SA_LOCATIONS) {
    if (lower.includes(loc.toLowerCase())) {
      entities.push({ text: loc, category: 'Location' });
    }
  }
  for (const stat of STATUTES) {
    if (lower.includes(stat.toLowerCase())) {
      entities.push({ text: stat, category: 'Statute' });
    }
  }
  for (const inst of INSTITUTIONS) {
    if (lower.includes(inst.toLowerCase())) {
      entities.push({ text: inst, category: 'Institution' });
    }
  }
  if (/gbv|gender[- ]based violence|survivor|femicide/i.test(regexNormalizedText)) {
    entities.push({ text: 'GBV Support & Prevention', category: 'Topic' });
  }
  if (/tender|procurement|corruption|whistleblow|municipal/i.test(regexNormalizedText)) {
    entities.push({ text: 'Public Procurement & GCL', category: 'Topic' });
  }

  // Stage 4 — Canonical Schema Normalization & Sentiment Classification
  let sentiment: CanonicalSocialPost['sentiment'] = 'Neutral';
  const urgentHits = URGENT_TERMS.filter((t) => lower.includes(t)).length;
  const constructiveHits = CONSTRUCTIVE_TERMS.filter((t) => lower.includes(t)).length;
  if (urgentHits >= 2) sentiment = 'Urgent';
  else if (urgentHits === 1 && constructiveHits === 0) sentiment = 'Critical';
  else if (constructiveHits >= 1) sentiment = 'Constructive';

  const cleanHandle = (input.authorHandle || '@civic_observer').startsWith('@')
    ? String(input.authorHandle || '@civic_observer')
    : `@${input.authorHandle}`;

  const nowIso = new Date().toISOString();
  const canonicalPost: CanonicalSocialPost = {
    id: `soc-${crypto.createHash('sha1').update(`${input.platform}:${original}:${input.externalPostId || ''}`).digest('hex').slice(0, 10)}`,
    provider: input.platform,
    externalPostId: input.externalPostId || bufferedQueueId,
    authorHandle: cleanHandle,
    authorDisplayName: input.authorDisplayName || cleanHandle.replace(/^@/, ''),
    authorVerified: Boolean(input.sourceOrigin === 'live_oauth' || cleanHandle.includes('powerdev') || cleanHandle.includes('sa_')),
    bodyClean: regexNormalizedText || original,
    bodyOriginal: original,
    mediaType: input.mediaType || 'text',
    mediaUrl: input.mediaUrl ?? null,
    thumbnailUrl: input.thumbnailUrl ?? null,
    permalink: input.permalink || 'https://powerdevintegrations.org/social-feed',
    hashtags,
    mentions,
    entities,
    sentiment,
    slangDetected: slangGateTriggered,
    nlpRoute: selectedModelPath,
    likesCount: Number(input.likesCount || 0),
    commentsCount: Number(input.commentsCount || 0),
    sharesCount: Number(input.sharesCount || 0),
    publishedAt: input.publishedAt || nowIso,
    ingestedAt: nowIso,
    attributionRequired: `Source Attribution: ${input.platform.toUpperCase()} (${cleanHandle})`,
    sourceOrigin: input.sourceOrigin || 'canonical_civic_feed',
  };

  return {
    inputText: original,
    sourcePlatform: input.platform,
    stage1Collection: {
      bufferedQueueId,
      rateLimitFallbackUsed: Boolean(input.rateLimitFallbackUsed),
      latencyMs: Math.max(1, Date.now() - started),
    },
    stage2Preprocessing: {
      strippedUrls: urlMatches,
      regexNormalizedText,
      slangTokensFound,
      slangGateTriggered,
      selectedModelPath,
    },
    stage3Extraction: {
      hashtags,
      mentions,
      entities,
    },
    stage4CanonicalPost: canonicalPost,
  };
}
