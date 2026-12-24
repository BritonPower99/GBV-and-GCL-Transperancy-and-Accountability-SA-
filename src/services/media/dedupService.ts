import crypto from 'node:crypto';

export function computeSha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function normalizeCanonicalUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const u = new URL(rawUrl.trim());
    const stripParams = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'fbclid',
      'gclid',
      'igshid',
    ];
    for (const key of stripParams) {
      u.searchParams.delete(key);
    }
    u.hash = '';
    const pathClean = u.pathname.replace(/\/+$/, '') || '/';
    u.pathname = pathClean;
    return u.toString().toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Deterministic 64-bit structural perceptual fingerprint over media byte chunks
 * (plus optional title shingle) for fast duplicate detection across re-encodes.
 */
export function computePerceptualFingerprint(buffer: Buffer, title = ''): string {
  const bins = new Array<number>(16).fill(0);
  const step = Math.max(1, Math.floor(buffer.length / 256));
  for (let i = 0; i < buffer.length; i += step) {
    const bucket = buffer[i] >> 4;
    bins[bucket] += 1;
  }
  const avg = bins.reduce((a, b) => a + b, 0) / 16;
  const binBits = bins.map((v) => (v >= avg ? '1' : '0')).join('');
  const titleHash = crypto
    .createHash('sha256')
    .update(title.trim().toLowerCase())
    .digest('hex')
    .slice(0, 8);
  return `pf-${parseInt(binBits, 2).toString(16).padStart(4, '0')}-${titleHash}`;
}

export interface DuplicateCandidate {
  id: string;
  contentHash: string;
  canonicalUrl: string | null;
  sourceId: string;
  providerItemId: string | null;
  perceptualFingerprint: string | null;
}

export function findDuplicateMediaAsset(
  incoming: {
    contentHash: string;
    canonicalUrl: string | null;
    sourceId: string;
    providerItemId: string | null;
    perceptualFingerprint: string | null;
  },
  existing: DuplicateCandidate[]
): { matchedAssetId: string; matchReason: string } | null {
  for (const item of existing) {
    if (incoming.contentHash && item.contentHash === incoming.contentHash) {
      return { matchedAssetId: item.id, matchReason: 'Exact SHA-256 content hash match' };
    }
    if (incoming.canonicalUrl && item.canonicalUrl && incoming.canonicalUrl === item.canonicalUrl) {
      return { matchedAssetId: item.id, matchReason: 'Normalized canonical URL match' };
    }
    if (
      incoming.providerItemId &&
      item.providerItemId &&
      item.sourceId === incoming.sourceId &&
      item.providerItemId === incoming.providerItemId
    ) {
      return { matchedAssetId: item.id, matchReason: 'Source provider item ID match' };
    }
    if (
      incoming.perceptualFingerprint &&
      item.perceptualFingerprint &&
      incoming.perceptualFingerprint === item.perceptualFingerprint
    ) {
      return { matchedAssetId: item.id, matchReason: 'Perceptual fingerprint match' };
    }
  }
  return null;
}
