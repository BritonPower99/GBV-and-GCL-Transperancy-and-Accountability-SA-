import crypto from 'node:crypto';
import type { MetaAuthArchitectureId, SocialProviderId } from '../../types/social.ts';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;

export interface PendingOAuthStateEntry {
  provider: SocialProviderId;
  nonceHash: string;
  codeVerifier?: string;
  metaAuthPath?: MetaAuthArchitectureId;
  expiresAt: number;
}

const globalOAuthStore = globalThis as typeof globalThis & {
  __socialOAuthPendingStates?: Map<string, PendingOAuthStateEntry>;
};

const pendingStates = (globalOAuthStore.__socialOAuthPendingStates ??= new Map());

export const OAUTH_STATE_COOKIE_NAME = 'oauth_state_nonce';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  if (originHeader === getExpectedOrigin()) return true;
  if (originHeader.startsWith('http://localhost:') || originHeader.startsWith('http://127.0.0.1:')) {
    return true;
  }
  return false;
}

export function getProviderCallbackUri(provider: SocialProviderId): string {
  return `${getAppUrl()}/auth/${provider}/callback`;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function generatePkceChallenge(): {
  codeVerifier: string;
  codeChallenge: string;
  method: 'S256';
} {
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier, 'utf8').digest('base64url');
  return { codeVerifier, codeChallenge, method: 'S256' };
}

export function createBrowserBoundOAuthState(
  provider: SocialProviderId,
  options?: { usePkce?: boolean; metaAuthPath?: MetaAuthArchitectureId }
): { state: string; nonce: string; codeChallenge?: string; codeVerifier?: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const pkce = options?.usePkce ? generatePkceChallenge() : null;

  pendingStates.set(state, {
    provider,
    nonceHash: sha256Hex(nonce),
    codeVerifier: pkce?.codeVerifier,
    metaAuthPath: options?.metaAuthPath,
    expiresAt: now + STATE_TTL_MS,
  });

  return {
    state,
    nonce,
    codeChallenge: pkce?.codeChallenge,
    codeVerifier: pkce?.codeVerifier,
  };
}

export function consumeBrowserBoundOAuthState(
  expectedProvider: SocialProviderId,
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: boolean; codeVerifier?: string; metaAuthPath?: MetaAuthArchitectureId } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use

  if (entry.provider !== expectedProvider || entry.expiresAt <= Date.now()) {
    return { valid: false };
  }

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

  return valid
    ? { valid: true, codeVerifier: entry.codeVerifier, metaAuthPath: entry.metaAuthPath }
    : { valid: false };
}

export function renderSocialOAuthCallbackHtml(
  provider: SocialProviderId,
  success: boolean,
  detail?: string
): string {
  const payload = success
    ? {
        type: 'OAUTH_MEDIA_SUCCESS',
        altType: 'OAUTH_AUTH_SUCCESS',
        provider,
        handle: detail || `${provider} connected`,
      }
    : {
        type: 'OAUTH_MEDIA_ERROR',
        altType: 'OAUTH_AUTH_ERROR',
        provider,
        error: detail || 'Authentication failed',
      };

  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeText = String(detail || (success ? 'Connected' : 'Failed')).replace(/[<>&"']/g, '');
  const statusHeading = success
    ? `Connected ${provider.toUpperCase()} (${safeText}).`
    : `${provider.toUpperCase()} authorization failed: ${safeText}`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>OAuth Callback</title>
  </head>
  <body style="font-family:system-ui,sans-serif;background:#090A0D;color:#F4F1EA;padding:24px;">
    <p>${statusHeading}</p>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/?view=social_apis';
        }
      })();
    </script>
  </body>
</html>`;
}
