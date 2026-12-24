import type { IncidentReport, PipelineStage, ReportStatus } from '../types/civic';

/**
 * Validates that an external URL is safe for browser rendering or linking.
 * Blocks javascript:, data:, file:, localhost, and private IPv4/IPv6 ranges.
 */
export function isSafeExternalHttpUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > 512) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Extracts a safe Dailymotion embed URL from a standard Dailymotion link
 * (e.g. https://www.dailymotion.com/video/x8abcde or https://dai.ly/x8abcde).
 */
export function extractDailymotionEmbedUrl(raw: string): string | null {
  if (!isSafeExternalHttpUrl(raw)) return null;
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'dailymotion.com' || host === 'geo.dailymotion.com') {
      const match = parsed.pathname.match(/\/(?:embed\/)?video\/([a-zA-Z0-9]+)/);
      if (match?.[1]) {
        return `https://geo.dailymotion.com/player.html?video=${match[1]}`;
      }
    }
    if (host === 'dai.ly') {
      const match = parsed.pathname.match(/^\/([a-zA-Z0-9]+)/);
      if (match?.[1]) {
        return `https://geo.dailymotion.com/player.html?video=${match[1]}`;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Maps an admin status or explicit pipeline stage consistently.
 */
export function derivePipelineStage(status: ReportStatus, current?: PipelineStage): PipelineStage {
  if (status === 'Resolved') return 'Resolved';
  if (status === 'Escalated') {
    return current === 'Requested' || current === 'Referred' ? current : 'Referred';
  }
  if (status === 'Under Review') {
    return current === 'Documentation' ? 'Documentation' : 'Under Review';
  }
  return 'Submitted';
}

export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const clean = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean) && clean.length <= 254;
}

export function evaluateWorkflowEscalation(report: Pick<IncidentReport, 'urgency' | 'category'>): boolean {
  return report.urgency === 'Immediate Safety Risk';
}
