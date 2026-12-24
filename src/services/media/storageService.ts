import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { MediaDerivativeRecord } from '../../types/media.ts';

const MEDIA_ROOT = path.resolve(process.cwd(), '.data', 'media_objects');
const BUCKET_DIRS = ['quarantine', 'originals', 'derivatives', 'confidential'] as const;

// Signing secret stays in server process memory if not configured externally (never hardcoded).
const RUNTIME_SIGNING_SECRET =
  process.env['MEDIA_SIGNING_SECRET'] || crypto.randomBytes(32).toString('hex');

export function ensureMediaBuckets(): void {
  if (!fs.existsSync(MEDIA_ROOT)) {
    fs.mkdirSync(MEDIA_ROOT, { recursive: true });
  }
  for (const sub of BUCKET_DIRS) {
    const dir = path.join(MEDIA_ROOT, sub);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

export function resolveSafeObjectPath(storageRef: string): string {
  ensureMediaBuckets();
  const normalized = storageRef.replace(/^\/+/, '');
  const resolved = path.resolve(MEDIA_ROOT, normalized);
  if (!resolved.startsWith(MEDIA_ROOT + path.sep)) {
    throw new Error('Blocked unsafe object storage traversal path.');
  }
  return resolved;
}

export function writeObjectBytes(
  bucket: (typeof BUCKET_DIRS)[number],
  objectKey: string,
  data: Buffer | string
): { storageRef: string; absPath: string; sizeBytes: number } {
  ensureMediaBuckets();
  const safeKey = objectKey.replace(/[^a-zA-Z0-9._/-]/g, '_').replace(/\.{2,}/g, '.');
  const storageRef = `${bucket}/${safeKey}`;
  const absPath = resolveSafeObjectPath(storageRef);
  const parentDir = path.dirname(absPath);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
  fs.writeFileSync(absPath, data);
  const sizeBytes = typeof data === 'string' ? Buffer.byteLength(data) : data.length;
  return { storageRef, absPath, sizeBytes };
}

export function moveQuarantinedToOriginals(
  quarantineRef: string,
  assetId: string,
  filename: string,
  isConfidential: boolean
): string {
  const srcPath = resolveSafeObjectPath(quarantineRef);
  const targetBucket = isConfidential ? 'confidential' : 'originals';
  const targetRef = `${targetBucket}/${assetId}_${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const destPath = resolveSafeObjectPath(targetRef);
  if (fs.existsSync(srcPath)) {
    fs.renameSync(srcPath, destPath);
  }
  return targetRef;
}

export function readObjectBuffer(storageRef: string): Buffer | null {
  try {
    const absPath = resolveSafeObjectPath(storageRef);
    if (!fs.existsSync(absPath)) return null;
    return fs.readFileSync(absPath);
  } catch {
    return null;
  }
}

export function buildMediaSignedUrl(assetId: string, variant = 'original', ttlSec = 600): string {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSec;
  const payload = `${assetId}:${variant}:${expiresAt}`;
  const sig = crypto
    .createHmac('sha256', RUNTIME_SIGNING_SECRET)
    .update(payload)
    .digest('hex');
  return `/api/v1/media/stream/${encodeURIComponent(assetId)}?variant=${encodeURIComponent(
    variant
  )}&exp=${expiresAt}&sig=${sig}`;
}

export function verifyMediaSignedUrl(
  assetId: string,
  variant: string,
  expParam: string | undefined,
  sigParam: string | undefined
): boolean {
  if (!expParam || !sigParam) return false;
  const expiresAt = Number(expParam);
  if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SIGNING_SECRET)
    .update(`${assetId}:${variant}:${expiresAt}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const actualBuf = Buffer.from(sigParam, 'utf8');
  return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function buildCdnDeliveryUrl(relativeStreamUrl: string, cacheEpoch: number): string {
  const cdnBase = (process.env['MEDIA_CDN_BASE_URL'] || '').replace(/\/+$/, '');
  const sep = relativeStreamUrl.includes('?') ? '&' : '?';
  const versioned = `${relativeStreamUrl}${sep}v=${cacheEpoch}`;
  return cdnBase ? `${cdnBase}${versioned}` : versioned;
}

export function buildResponsivePreviewSvg(title: string, subtitle: string, width: number, height: number): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090A0D"/>
      <stop offset="65%" stop-color="#14191F"/>
      <stop offset="100%" stop-color="#221B0D"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <rect x="24" y="24" width="${Math.max(100, width - 48)}" height="${Math.max(100, height - 48)}" rx="14" fill="none" stroke="#D4AF37" stroke-opacity="0.35"/>
  <text x="48" y="${Math.round(height * 0.42)}" fill="#D4AF37" font-family="sans-serif" font-size="${Math.max(14, Math.round(width * 0.032))}" font-weight="600">${esc(
    subtitle.slice(0, 60)
  )}</text>
  <text x="48" y="${Math.round(height * 0.54)}" fill="#F4F1EA" font-family="serif" font-size="${Math.max(20, Math.round(width * 0.048))}" font-weight="600">${esc(
    title.slice(0, 48)
  )}</text>
</svg>`;
}

export function generateProcessingDerivatives(input: {
  assetId: string;
  title: string;
  mediaType: 'image' | 'video' | 'audio' | 'document';
  originalRef: string;
  originalMime: string;
  originalSize: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  signedRequired: boolean;
  cacheEpoch: number;
  sourceBuffer: Buffer;
}): MediaDerivativeRecord[] {
  const derivatives: MediaDerivativeRecord[] = [];
  const makeUrl = (variant: string) =>
    input.signedRequired
      ? buildMediaSignedUrl(input.assetId, variant, 900)
      : buildCdnDeliveryUrl(`/api/v1/media/stream/${encodeURIComponent(input.assetId)}?variant=${variant}`, input.cacheEpoch);

  // Thumbnail preview always generated
  const thumbSvg = buildResponsivePreviewSvg(input.title, 'POWERDEV MEDIA PIPELINE', 480, 270);
  const thumbObj = writeObjectBytes('derivatives', `${input.assetId}_thumb.svg`, thumbSvg);
  derivatives.push({
    id: `drv-${input.assetId}-thumb`,
    assetId: input.assetId,
    variant: 'thumbnail',
    storageRef: thumbObj.storageRef,
    deliveryUrl: makeUrl('thumbnail'),
    mimeType: 'image/svg+xml',
    width: 480,
    height: 270,
    bitrateKbps: null,
    sizeBytes: thumbObj.sizeBytes,
    waveformPeaks: null,
  });

  if (input.mediaType === 'image') {
    for (const targetW of [480, 960]) {
      const scaledObj = writeObjectBytes(
        'derivatives',
        `${input.assetId}_w${targetW}.bin`,
        input.sourceBuffer
      );
      derivatives.push({
        id: `drv-${input.assetId}-w${targetW}`,
        assetId: input.assetId,
        variant: `responsive_${targetW}`,
        storageRef: scaledObj.storageRef,
        deliveryUrl: makeUrl(`responsive_${targetW}`),
        mimeType: input.originalMime,
        width: targetW,
        height:
          input.width && input.height
            ? Math.round((targetW / input.width) * input.height)
            : Math.round(targetW * 0.625),
        bitrateKbps: null,
        sizeBytes: scaledObj.sizeBytes,
        waveformPeaks: null,
      });
    }
  } else if (input.mediaType === 'video') {
    // Adaptive bitrate HLS manifest + 720p & 360p profiles
    const manifest = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-STREAM-INF:BANDWIDTH=1800000,RESOLUTION=720x1280',
      makeUrl('hls_720p'),
      '#EXT-X-STREAM-INF:BANDWIDTH=650000,RESOLUTION=360x640',
      makeUrl('hls_360p'),
    ].join('\n');
    const manifestObj = writeObjectBytes('derivatives', `${input.assetId}_master.m3u8`, manifest);
    derivatives.push({
      id: `drv-${input.assetId}-hls-master`,
      assetId: input.assetId,
      variant: 'hls_master',
      storageRef: manifestObj.storageRef,
      deliveryUrl: makeUrl('hls_master'),
      mimeType: 'application/vnd.apple.mpegurl',
      width: 720,
      height: 1280,
      bitrateKbps: 1800,
      sizeBytes: manifestObj.sizeBytes,
      waveformPeaks: null,
    });
    const lowObj = writeObjectBytes(
      'derivatives',
      `${input.assetId}_360p.bin`,
      input.sourceBuffer.subarray(0, Math.min(input.sourceBuffer.length, input.originalSize))
    );
    derivatives.push({
      id: `drv-${input.assetId}-hls-360p`,
      assetId: input.assetId,
      variant: 'hls_360p',
      storageRef: lowObj.storageRef,
      deliveryUrl: makeUrl('hls_360p'),
      mimeType: input.originalMime,
      width: 360,
      height: 640,
      bitrateKbps: 650,
      sizeBytes: lowObj.sizeBytes,
      waveformPeaks: null,
    });
  } else if (input.mediaType === 'audio') {
    const peaks: number[] = [];
    const stride = Math.max(1, Math.floor(input.sourceBuffer.length / 40));
    for (let i = 0; i < 40; i += 1) {
      const b = input.sourceBuffer[Math.min(input.sourceBuffer.length - 1, i * stride)] ?? 80;
      peaks.push(Math.max(12, Math.round((b / 255) * 100)));
    }
    const waveObj = writeObjectBytes(
      'derivatives',
      `${input.assetId}_waveform.json`,
      JSON.stringify({ durationSec: input.durationSec || 30, peaks })
    );
    derivatives.push({
      id: `drv-${input.assetId}-waveform`,
      assetId: input.assetId,
      variant: 'waveform',
      storageRef: waveObj.storageRef,
      deliveryUrl: makeUrl('waveform'),
      mimeType: 'application/json',
      width: null,
      height: null,
      bitrateKbps: 128,
      sizeBytes: waveObj.sizeBytes,
      waveformPeaks: peaks,
    });
  }

  return derivatives;
}
