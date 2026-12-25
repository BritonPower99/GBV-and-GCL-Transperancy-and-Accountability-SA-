import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { registerMediaPipelineRoutes } from './src/routes/mediaRoutes';
import { registerSocialIntegrationRoutes } from './src/routes/socialRoutes';
import { registerScamShieldRoutes } from './src/routes/scamShieldRoutes';
import { getOrCreateUser } from './src/db/mediaRepository';
import {
  CHAT_CHANNELS,
  SEED_CHAT_MESSAGES,
  SEED_EVIDENCE,
  SEED_GOVERNANCE,
  SEED_MODERATION_FLAGS,
  SEED_ORG_ROLES,
  SEED_POSTS,
  SEED_REPORTS,
  SEED_WORKFLOWS,
} from './src/data/seedData';
import type {
  AdminAlert,
  AuditLog,
  ChatMessage,
  CivicPost,
  EncryptedPayload,
  EvidenceRecord,
  FactClassification,
  FactTier,
  GovernanceConfig,
  GroundingSource,
  IncidentReport,
  ModerationFlag,
  OrgRole,
  OrgStaffRole,
  PipelineStage,
  PostComment,
  Province,
  ReportCategory,
  ReportStatus,
  ReportUrgency,
  SignInLog,
  WorkflowRule,
} from './src/types/civic';
import { PIPELINE_STAGES } from './src/types/civic';
import { computeAccountabilityMetrics } from './src/utils/metrics';
import {
  derivePipelineStage,
  evaluateWorkflowEscalation,
  isSafeExternalHttpUrl,
  isValidEmailAddress,
  normalizeEmail,
} from './src/utils/validation';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Load Firebase projectId from provisioned config
let FIREBASE_PROJECT_ID = '';
try {
  const fbConfigRaw = fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8');
  const fbConfig = JSON.parse(fbConfigRaw) as { projectId?: string };
  FIREBASE_PROJECT_ID = String(fbConfig.projectId || '');
} catch {
  FIREBASE_PROJECT_ID = '';
}

const BOOTSTRAP_ADMIN_EMAILS = new Set([
  'bopapebriton5@gmail.com',
  'powerdevintegrations@gmail.com',
]);

// --- Local Persistent Store ---
const DATA_DIR = path.join(__dirname, '.data');
const STORE_FILE = path.join(DATA_DIR, 'civic_store.json');

interface CivicStore {
  posts: CivicPost[];
  reports: IncidentReport[];
  chatMessages: Record<string, ChatMessage[]>;
  evidence: EvidenceRecord[];
  moderationFlags: ModerationFlag[];
  orgRoles: OrgRole[];
  auditLogs: AuditLog[];
  signInLogs: SignInLog[];
  workflows: WorkflowRule[];
  governance: GovernanceConfig;
  adminAlerts: AdminAlert[];
}

function hydrateReportDefaults(r: Partial<IncidentReport>): IncidentReport {
  const status: ReportStatus = r.status || 'Submitted';
  return {
    ...(r as IncidentReport),
    pipelineStage: r.pipelineStage || derivePipelineStage(status),
    factTier:
      r.factTier ||
      (status === 'Resolved'
        ? 'Verified Official Finding'
        : status === 'Escalated'
          ? 'Under Investigation'
          : 'Allegation (Unverified)'),
  };
}

function hydratePostDefaults(p: Partial<CivicPost>): CivicPost {
  return {
    ...(p as CivicPost),
    factClassification:
      p.factClassification ||
      (p.verificationStatus === 'Verified Evidence'
        ? 'Verified Official Record'
        : p.verificationStatus === 'Under Review'
          ? 'Allegation — Unverified'
          : 'Community Dispatch'),
  };
}

function loadInitialStore(): CivicStore {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CivicStore>;
      return {
        posts: Array.isArray(parsed.posts) ? parsed.posts.map(hydratePostDefaults) : structuredClone(SEED_POSTS),
        reports: Array.isArray(parsed.reports)
          ? parsed.reports.map(hydrateReportDefaults)
          : structuredClone(SEED_REPORTS),
        chatMessages: parsed.chatMessages || structuredClone(SEED_CHAT_MESSAGES),
        evidence: Array.isArray(parsed.evidence) ? parsed.evidence : structuredClone(SEED_EVIDENCE),
        moderationFlags: Array.isArray(parsed.moderationFlags)
          ? parsed.moderationFlags
          : structuredClone(SEED_MODERATION_FLAGS),
        orgRoles: Array.isArray(parsed.orgRoles) ? parsed.orgRoles : structuredClone(SEED_ORG_ROLES),
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        signInLogs: Array.isArray(parsed.signInLogs) ? parsed.signInLogs : [],
        workflows: Array.isArray(parsed.workflows) ? parsed.workflows : structuredClone(SEED_WORKFLOWS),
        governance: parsed.governance || structuredClone(SEED_GOVERNANCE),
        adminAlerts: Array.isArray(parsed.adminAlerts) ? parsed.adminAlerts : [],
      };
    }
  } catch {
    // Fall back to deterministic seed state
  }
  return {
    posts: structuredClone(SEED_POSTS),
    reports: structuredClone(SEED_REPORTS),
    chatMessages: structuredClone(SEED_CHAT_MESSAGES),
    evidence: structuredClone(SEED_EVIDENCE),
    moderationFlags: structuredClone(SEED_MODERATION_FLAGS),
    orgRoles: structuredClone(SEED_ORG_ROLES),
    auditLogs: [
      {
        id: 'audit-init-1',
        actorEmail: 'powerdevintegrations@gmail.com',
        action: 'SYSTEM_BOOTSTRAP',
        detail: 'Initialized organization RBAC allowlist, POPIA charter, and evidence audit trail.',
        createdAt: '2026-12-13T08:00:00.000Z',
      },
    ],
    signInLogs: [],
    workflows: structuredClone(SEED_WORKFLOWS),
    governance: structuredClone(SEED_GOVERNANCE),
    adminAlerts: [],
  };
}

function persistStore(s: CivicStore): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(s, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist local store:', err instanceof Error ? err.message : String(err));
  }
}

const store = loadInitialStore();

function recordAudit(actorEmail: string, action: string, detail: string): AuditLog {
  const entry: AuditLog = {
    id: `audit-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    actorEmail,
    action: action.slice(0, 120),
    detail: detail.slice(0, 400),
    createdAt: new Date().toISOString(),
  };
  store.auditLogs.unshift(entry);
  if (store.auditLogs.length > 200) {
    store.auditLogs = store.auditLogs.slice(0, 200);
  }
  return entry;
}

function createAdminAlert(alert: Omit<AdminAlert, 'id' | 'createdAt' | 'read'>): AdminAlert {
  const created: AdminAlert = {
    ...alert,
    id: `alert-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    createdAt: new Date().toISOString(),
    read: false,
  };
  store.adminAlerts.unshift(created);
  if (store.adminAlerts.length > 100) {
    store.adminAlerts = store.adminAlerts.slice(0, 100);
  }
  broadcastEvent({ type: 'admin:alert', payload: created });
  return created;
}

// --- Firebase ID Token Verification (Cryptographic RS256 using Google X.509 Certs) ---
let cachedCerts: Record<string, string> = {};
let certCacheExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certCacheExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase token signing certificates.');
  }
  const cacheHeader = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheHeader.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certCacheExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

function base64UrlDecode(str: string): Buffer {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64');
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  provider?: string;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Firebase project configuration is unavailable.');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    firebase?: { sign_in_provider?: string };
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token signing algorithm.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (!payload.sub || !payload.exp || payload.exp <= nowSec) {
    throw new Error('Token expired or missing subject.');
  }
  if (payload.iat && payload.iat > nowSec + 300) {
    throw new Error('Token issued in the future.');
  }

  const certs = await getFirebasePublicCerts();
  const pem = certs[header.kid];
  if (!pem) {
    throw new Error('Signing certificate not found for token.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const validSig = verifier.verify(pem, base64UrlDecode(sigB64));
  if (!validSig) {
    throw new Error('Invalid token cryptographic signature.');
  }

  return {
    uid: payload.sub,
    email: normalizeEmail(payload.email || ''),
    emailVerified: payload.email_verified === true,
    name: payload.name,
    provider: payload.firebase?.sign_in_provider || 'google.com',
  };
}

function getOrgRoleForEmail(email: string): OrgRole | null {
  const clean = normalizeEmail(email);
  if (!clean) return null;
  const found = store.orgRoles.find((r) => normalizeEmail(r.email) === clean && r.active);
  if (found) return found;
  if (BOOTSTRAP_ADMIN_EMAILS.has(clean)) {
    return {
      id: 'role-bootstrap',
      email: clean,
      role: 'Super Admin',
      active: true,
      approvedBy: 'System Bootstrap',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }
  return null;
}

interface AuthedRequest extends Request {
  verifiedUser?: VerifiedFirebaseUser;
  orgRole?: OrgRole;
}

async function requireOrgAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    return res.status(401).json({ error: 'Organization authentication required.' });
  }
  try {
    const verified = await verifyFirebaseIdToken(match[1]);
    if (!verified.emailVerified || !verified.email) {
      return res.status(403).json({ error: 'Verified organization email address is required.' });
    }
    const orgRole = getOrgRoleForEmail(verified.email);
    if (!orgRole) {
      return res.status(403).json({
        error: `Access restricted to organization-approved emails. (${verified.email} is not approved.)`,
      });
    }
    req.verifiedUser = verified;
    req.orgRole = orgRole;
    return next();
  } catch (err) {
    return res.status(401).json({
      error: err instanceof Error ? err.message : 'Invalid authentication token.',
    });
  }
}

// --- Validation Constants ---
const VALID_PROVINCES = new Set<Province>([
  'Gauteng',
  'Western Cape',
  'KwaZulu-Natal',
  'Eastern Cape',
  'Limpopo',
  'Mpumalanga',
  'Free State',
  'North West',
  'Northern Cape',
  'National',
]);

const VALID_REPORT_CATEGORIES = new Set<ReportCategory>([
  'Gender-Based Violence (GBV)',
  'Government Corruption',
  'Lawlessness & Misconduct',
  'Public Service Neglect',
]);

const VALID_URGENCY = new Set<ReportUrgency>(['Standard', 'High Priority', 'Immediate Safety Risk']);
const VALID_STATUSES = new Set<ReportStatus>(['Submitted', 'Under Review', 'Escalated', 'Resolved']);
const VALID_PIPELINE = new Set<PipelineStage>(PIPELINE_STAGES);
const VALID_FACT_TIERS = new Set<FactTier>([
  'Allegation (Unverified)',
  'Under Investigation',
  'Verified Official Finding',
]);
const VALID_ORG_ROLES = new Set<OrgStaffRole>([
  'Super Admin',
  'Compliance Officer',
  'Moderation Lead',
  'Case Analyst',
]);

function isSafeMediaRef(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/src/assets/')) return trimmed.slice(0, 512);
  if (
    (trimmed.startsWith('data:image/') || trimmed.startsWith('data:audio/')) &&
    trimmed.length <= 2_500_000
  ) {
    return trimmed;
  }
  if (isSafeExternalHttpUrl(trimmed)) return trimmed.slice(0, 512);
  return undefined;
}

// --- WebSocket Hub ---
interface ConnectedClient {
  ws: WebSocket;
  clientId: string;
  displayName: string;
  channelId: string;
}

const clients = new Map<WebSocket, ConnectedClient>();

function broadcastEvent(event: { type: string; payload: unknown }, channelFilter?: string): void {
  const serialized = JSON.stringify(event);
  for (const [socket, meta] of clients.entries()) {
    if (socket.readyState !== WebSocket.OPEN) continue;
    if (channelFilter && meta.channelId !== channelFilter) continue;
    socket.send(serialized);
  }
}

function broadcastPresence(): void {
  const channelCounts: Record<string, number> = {};
  for (const channel of CHAT_CHANNELS) {
    channelCounts[channel.id] = 0;
  }
  const participants: Array<{ clientId: string; displayName: string; channelId: string }> = [];
  for (const meta of clients.values()) {
    channelCounts[meta.channelId] = (channelCounts[meta.channelId] || 0) + 1;
    participants.push({
      clientId: meta.clientId,
      displayName: meta.displayName,
      channelId: meta.channelId,
    });
  }
  broadcastEvent({
    type: 'chat:presence',
    payload: {
      onlineCount: clients.size,
      channelCounts,
      participants: participants.slice(0, 25),
    },
  });
}

function broadcastMetrics(): void {
  const metrics = computeAccountabilityMetrics(store.reports);
  broadcastEvent({
    type: 'metrics:updated',
    payload: metrics,
  });
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractGroundingSources(response: unknown): GroundingSource[] {
  const r = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      };
    }>;
  };
  const chunks = r?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && isSafeExternalHttpUrl(uri) && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        uri,
        title: (title || new URL(uri).hostname).slice(0, 140),
      });
    }
  }
  return sources.slice(0, 8);
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors());
  app.use(cookieParser());
  app.use(express.json({ limit: '16mb' }));

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'GBV & GCL Transparency and Accountability',
      postsCount: store.posts.length,
      reportsCount: store.reports.length,
      evidenceCount: store.evidence.length,
      wsClients: clients.size,
      timestamp: new Date().toISOString(),
    });
  });

  // --- Governance / POPIA Charter / FAQs ---
  app.get('/api/governance', (_req, res) => {
    res.json({ governance: store.governance });
  });

  // --- Auth Session & Role Check + Sign-In Analytics ---
  app.post('/api/auth/signin-log', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
      return res.status(401).json({ error: 'Bearer token required.' });
    }
    try {
      const verified = await verifyFirebaseIdToken(match[1]);
      const orgRole = verified.emailVerified ? getOrgRoleForEmail(verified.email) : null;

      const logEntry: SignInLog = {
        id: `signin-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        uid: verified.uid,
        email: verified.email || 'unknown',
        displayName: String(req.body?.displayName || verified.name || 'Authenticated User').slice(0, 80),
        provider: verified.provider || 'google.com',
        isOrgAdmin: Boolean(orgRole),
        timestamp: new Date().toISOString(),
      };
      store.signInLogs.unshift(logEntry);
      if (store.signInLogs.length > 200) {
        store.signInLogs = store.signInLogs.slice(0, 200);
      }
      await getOrCreateUser(verified.uid, verified.email, logEntry.displayName).catch(() => null);
      persistStore(store);

      return res.json({
        ok: true,
        isOrgAdmin: Boolean(orgRole),
        orgRole: orgRole?.role || null,
        email: verified.email,
      });
    } catch (err) {
      return res.status(401).json({
        error: err instanceof Error ? err.message : 'Unable to verify authentication.',
      });
    }
  });

  // --- Social Feed, Reels & Audio ---
  app.get('/api/posts', (_req, res) => {
    res.json({ posts: store.posts });
  });

  app.post('/api/posts', (req, res) => {
    const body = req.body || {};
    const title = String(body.title || '').trim();
    const content = String(body.content || '').trim();
    if (title.length < 3 || title.length > 160) {
      return res.status(400).json({ error: 'Post title must be between 3 and 160 characters.' });
    }
    if (content.length < 5 || content.length > 2000) {
      return res.status(400).json({ error: 'Post content must be between 5 and 2000 characters.' });
    }

    const isAnonymous = Boolean(body.isAnonymous);
    const province: Province = VALID_PROVINCES.has(body.province) ? body.province : 'National';
    const mediaType =
      body.mediaType === 'image' || body.mediaType === 'reel' || body.mediaType === 'audio'
        ? body.mediaType
        : 'text';
    const externalVideoUrl =
      typeof body.externalVideoUrl === 'string' && isSafeExternalHttpUrl(body.externalVideoUrl)
        ? body.externalVideoUrl.trim().slice(0, 512)
        : undefined;

    const factClassification: FactClassification =
      body.factClassification === 'Allegation — Unverified' ||
      body.factClassification === 'Corroborated Evidence' ||
      body.factClassification === 'Community Dispatch'
        ? body.factClassification
        : 'Community Dispatch';

    const contentWarning =
      typeof body.contentWarning === 'string' && body.contentWarning.trim()
        ? body.contentWarning.trim().slice(0, 160)
        : undefined;

    const now = new Date().toISOString();

    const newPost: CivicPost = {
      id: `post-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      authorId: isAnonymous
        ? `anon-${crypto.randomBytes(3).toString('hex')}`
        : String(body.authorId || 'citizen-observer').slice(0, 64),
      authorName: isAnonymous
        ? 'Anonymous Whistleblower'
        : String(body.authorName || 'Citizen Observer').trim().slice(0, 80),
      authorRole: isAnonymous
        ? 'Protected Reporter'
        : String(body.authorRole || 'Citizen Observer').trim().slice(0, 60),
      authorAvatar: isAnonymous
        ? undefined
        : typeof body.authorAvatar === 'string'
          ? body.authorAvatar.slice(0, 512)
          : undefined,
      isAnonymous,
      category:
        body.category === 'GBV Support & Incident' ||
        body.category === 'Government Corruption & Lawlessness' ||
        body.category === 'Community Action' ||
        body.category === 'Legal & Policy'
          ? body.category
          : 'Community Action',
      province,
      title,
      content,
      mediaType,
      mediaUrl: isSafeMediaRef(body.mediaUrl),
      externalVideoUrl,
      audioDurationSec: mediaType === 'audio' ? Number(body.audioDurationSec || 35) : undefined,
      reelDurationSec: mediaType === 'reel' ? Number(body.reelDurationSec || 24) : undefined,
      reelCaptions: Array.isArray(body.reelCaptions)
        ? body.reelCaptions.slice(0, 8).map((c: unknown) => String(c).slice(0, 140))
        : undefined,
      factClassification,
      contentWarning,
      verificationStatus: 'Community Report',
      likesCount: 0,
      solidarityCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      comments: [],
      createdAt: now,
      updatedAt: now,
    };

    store.posts.unshift(newPost);
    persistStore(store);
    broadcastEvent({ type: 'post:created', payload: newPost });
    return res.status(201).json({ ok: true, post: newPost });
  });

  app.post('/api/posts/:id/react', (req, res) => {
    const post = store.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });

    const reactionType = req.body?.type === 'solidarity' ? 'solidarity' : 'like';
    const delta = req.body?.active === false ? -1 : 1;

    if (reactionType === 'solidarity') {
      post.solidarityCount = Math.max(0, post.solidarityCount + delta);
    } else {
      post.likesCount = Math.max(0, post.likesCount + delta);
    }
    post.updatedAt = new Date().toISOString();
    persistStore(store);
    broadcastEvent({ type: 'post:updated', payload: post });
    return res.json({ ok: true, post });
  });

  app.post('/api/posts/:id/share', (req, res) => {
    const post = store.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });

    post.sharesCount += 1;
    post.updatedAt = new Date().toISOString();
    persistStore(store);
    broadcastEvent({ type: 'post:updated', payload: post });
    return res.json({ ok: true, post });
  });

  app.post('/api/posts/:id/comments', (req, res) => {
    const post = store.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });

    const bodyText = String(req.body?.body || '').trim();
    if (bodyText.length < 1 || bodyText.length > 600) {
      return res.status(400).json({ error: 'Comment must be between 1 and 600 characters.' });
    }

    const isAnonymous = Boolean(req.body?.isAnonymous);
    const comment: PostComment = {
      id: `cmt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      postId: post.id,
      authorId: isAnonymous ? 'anon' : String(req.body?.authorId || 'citizen').slice(0, 64),
      authorName: isAnonymous
        ? 'Anonymous Observer'
        : String(req.body?.authorName || 'Citizen Observer').trim().slice(0, 80),
      authorRole: isAnonymous
        ? 'Protected Reporter'
        : String(req.body?.authorRole || 'Citizen Observer').trim().slice(0, 60),
      body: bodyText,
      createdAt: new Date().toISOString(),
    };

    post.comments.push(comment);
    post.commentsCount = post.comments.length;
    post.updatedAt = comment.createdAt;
    persistStore(store);
    broadcastEvent({ type: 'post:updated', payload: post });
    return res.status(201).json({ ok: true, comment, post });
  });

  // --- Abuse & Content Moderation Reporting (Triggers Live Admin Alert) ---
  app.post('/api/moderation/flag', (req, res) => {
    const targetId = String(req.body?.targetId || '').trim();
    const targetType =
      req.body?.targetType === 'comment' || req.body?.targetType === 'report'
        ? req.body.targetType
        : 'post';
    const reason = String(req.body?.reason || '').trim();
    if (!targetId || reason.length < 4 || reason.length > 300) {
      return res.status(400).json({ error: 'Moderation reason must be between 4 and 300 characters.' });
    }

    const postMatch = store.posts.find((p) => p.id === targetId);
    const now = new Date().toISOString();
    const flag: ModerationFlag = {
      id: `flag-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      targetId,
      targetType,
      targetTitle: postMatch?.title || String(req.body?.targetTitle || targetId).slice(0, 120),
      reason,
      reporterId: String(req.body?.reporterId || 'community-member').slice(0, 64),
      reporterName: String(req.body?.reporterName || 'Community Member').slice(0, 80),
      status: 'Open',
      createdAt: now,
      updatedAt: now,
    };
    store.moderationFlags.unshift(flag);

    const wf2 = store.workflows.find((w) => w.id === 'wf-2' && w.enabled);
    if (wf2) {
      wf2.executionsCount += 1;
      wf2.lastTriggeredAt = now;
    }

    recordAudit('moderation-intake', 'ABUSE_FLAG_CREATED', `${flag.targetType} ${flag.targetId}: ${flag.reason}`);
    createAdminAlert({
      kind: 'moderation',
      title: `Moderation Alert: ${flag.targetTitle}`,
      summary: flag.reason,
    });
    persistStore(store);

    return res.status(201).json({ ok: true, flag });
  });

  // --- Evidence Centre ---
  app.get('/api/evidence', (_req, res) => {
    res.json({ evidence: store.evidence });
  });

  // --- Accountability Reports & Zero-Knowledge Anonymous Intake ---
  app.get('/api/reports', (_req, res) => {
    res.json({ reports: store.reports });
  });

  app.get('/api/metrics', (_req, res) => {
    res.json({ metrics: computeAccountabilityMetrics(store.reports) });
  });

  app.post('/api/anonymous-reports', (req, res) => {
    const body = req.body || {};
    const title = String(body.title || '').trim();
    const municipality = String(body.municipality || '').trim();
    const publicSummary = String(body.publicSummary || '').trim();
    const trackingCode = String(
      body.trackingCode || `ANON-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
    )
      .trim()
      .toUpperCase();
    const zkCommitment = String(body.zkCommitment || '').trim();

    if (title.length < 4 || title.length > 160) {
      return res.status(400).json({ error: 'Incident title must be between 4 and 160 characters.' });
    }
    if (municipality.length < 2 || municipality.length > 100) {
      return res.status(400).json({ error: 'Municipality or district is required.' });
    }
    if (!VALID_REPORT_CATEGORIES.has(body.category)) {
      return res.status(400).json({ error: 'Invalid report category.' });
    }
    if (!VALID_PROVINCES.has(body.province)) {
      return res.status(400).json({ error: 'Invalid province.' });
    }
    if (!VALID_URGENCY.has(body.urgency)) {
      return res.status(400).json({ error: 'Invalid urgency level.' });
    }
    if (!/^[A-Z0-9\-]{6,32}$/.test(trackingCode)) {
      return res.status(400).json({ error: 'Invalid tracking code format.' });
    }
    if (body.isZeroKnowledge && !/^[a-f0-9]{64}$/i.test(zkCommitment)) {
      return res.status(400).json({ error: 'Valid SHA-256 zero-knowledge commitment is required.' });
    }

    const encryptedDetails: EncryptedPayload | undefined =
      body.encryptedDetails &&
      body.encryptedDetails.algorithm === 'AES-GCM-256' &&
      typeof body.encryptedDetails.ciphertextB64 === 'string' &&
      typeof body.encryptedDetails.ivB64 === 'string' &&
      typeof body.encryptedDetails.saltB64 === 'string'
        ? {
            algorithm: 'AES-GCM-256',
            kdf: 'PBKDF2-SHA256',
            saltB64: body.encryptedDetails.saltB64,
            ivB64: body.encryptedDetails.ivB64,
            ciphertextB64: body.encryptedDetails.ciphertextB64,
          }
        : undefined;

    const now = new Date().toISOString();
    const autoEscalate = evaluateWorkflowEscalation({
      urgency: body.urgency,
      category: body.category,
    });
    const initialStatus: ReportStatus = autoEscalate ? 'Escalated' : 'Submitted';

    const report: IncidentReport = {
      id: `rep-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      trackingCode,
      zkCommitment: zkCommitment || crypto.createHash('sha256').update(trackingCode).digest('hex'),
      isAnonymous: body.isAnonymous !== false,
      isZeroKnowledge: Boolean(encryptedDetails),
      category: body.category,
      urgency: body.urgency,
      province: body.province,
      municipality,
      title,
      publicSummary:
        publicSummary.slice(0, 280) || 'Zero-knowledge encrypted incident filed for civic oversight.',
      encryptedDetails,
      status: initialStatus,
      pipelineStage: autoEscalate ? 'Referred' : 'Submitted',
      factTier: 'Allegation (Unverified)',
      responseHours: null,
      followUpNotes: [],
      createdAt: now,
      updatedAt: now,
    };

    store.reports.unshift(report);

    if (autoEscalate) {
      const wf1 = store.workflows.find((w) => w.id === 'wf-1' && w.enabled);
      if (wf1) {
        wf1.executionsCount += 1;
        wf1.lastTriggeredAt = now;
      }
    }

    recordAudit(
      'zk-intake-gateway',
      'INCIDENT_REPORT_FILED',
      `${report.trackingCode} (${report.category} · ${report.province} · ${report.urgency})`
    );
    createAdminAlert({
      kind: 'report',
      title: `New ${report.category} Report (${report.trackingCode})`,
      summary: `${report.province} · ${report.municipality} — ${report.title}`,
      trackingCode: report.trackingCode,
      urgency: report.urgency,
    });

    persistStore(store);
    broadcastEvent({ type: 'report:created', payload: report });
    broadcastMetrics();

    return res.status(201).json({ ok: true, report, trackingCode: report.trackingCode });
  });

  app.get('/api/anonymous-reports/:trackingCode', (req, res) => {
    const code = String(req.params.trackingCode || '').trim().toUpperCase();
    const report = store.reports.find((r) => r.trackingCode === code);
    if (!report) {
      return res.status(404).json({ error: 'No report found with that tracking code.' });
    }
    return res.json({ ok: true, report });
  });

  app.post('/api/anonymous-reports/:trackingCode/followup', (req, res) => {
    const code = String(req.params.trackingCode || '').trim().toUpperCase();
    const report = store.reports.find((r) => r.trackingCode === code);
    if (!report) {
      return res.status(404).json({ error: 'No report found with that tracking code.' });
    }
    const providedCommitment = String(req.body?.zkCommitment || '').trim();
    if (report.isZeroKnowledge && providedCommitment !== report.zkCommitment) {
      return res.status(403).json({ error: 'Zero-knowledge commitment verification failed.' });
    }
    const encryptedNote = req.body?.encryptedNote;
    if (!encryptedNote || typeof encryptedNote.ciphertextB64 !== 'string') {
      return res.status(400).json({ error: 'Encrypted follow-up payload is required.' });
    }

    const note = {
      id: `note-${Date.now()}`,
      createdAt: new Date().toISOString(),
      encryptedNote,
      statusAtNote: report.status,
    };
    report.followUpNotes.push(note);
    report.updatedAt = note.createdAt;
    persistStore(store);
    broadcastEvent({ type: 'report:updated', payload: report });
    return res.status(201).json({ ok: true, report });
  });

  // Public status filter kept compatible while full pipeline/evidence controls live under /api/admin
  app.patch('/api/reports/:id/status', (req, res) => {
    const report = store.reports.find((r) => r.id === req.params.id);
    if (!report) {
      return res.status(404).json({ error: 'Report not found.' });
    }
    const nextStatus = req.body?.status as ReportStatus;
    if (!VALID_STATUSES.has(nextStatus)) {
      return res.status(400).json({ error: 'Invalid status value.' });
    }

    const now = new Date();
    const createdMs = new Date(report.createdAt).getTime();
    const elapsedHours = Math.max(0.5, Number(((now.getTime() - createdMs) / 3600000).toFixed(1)));

    report.status = nextStatus;
    report.pipelineStage = derivePipelineStage(nextStatus, report.pipelineStage);
    if (report.responseHours === null || nextStatus === 'Resolved') {
      report.responseHours = elapsedHours;
    }
    report.updatedAt = now.toISOString();

    persistStore(store);
    broadcastEvent({ type: 'report:updated', payload: report });
    broadcastMetrics();
    return res.json({ ok: true, report });
  });

  // --- Deep Search & Google Online Source Connection (Gemini + Google Search Grounding) ---
  app.post('/api/research', async (req, res) => {
    const query = String(req.body?.query || '').trim();
    const focus = String(req.body?.focus || 'South Africa GBV laws, political news & GCL transparency').trim();
    if (query.length < 3 || query.length > 260) {
      return res.status(400).json({ error: 'Research query must be between 3 and 260 characters.' });
    }

    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are a South African public-interest civic research assistant for the "GBV & GCL Transparency and Accountability" platform.
Search and summarize verified, up-to-date public-interest information, legislation, or news (including official SA government/gazette documents, Parliamentary updates, SIU/Public Protector briefings, or reputable media/video dispatches) for:
Focus area: ${focus}
Query: ${query}

Rules:
1. Keep the briefing strictly factual, neutral, and distinguish allegations from verified court/official findings.
2. Output plain structured sections: a concise 2-paragraph overview followed by 3 bulleted key South African legal/policy updates or action points starting with "- ".`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const text = (response.text || '').trim();
      const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
      const lawsAndUpdates = lines
        .filter((l) => l.startsWith('- ') || l.startsWith('* '))
        .map((l) => l.replace(/^[-*]\s+/, ''))
        .slice(0, 6);
      const summary = lines
        .filter((l) => !l.startsWith('- ') && !l.startsWith('* '))
        .join('\n\n')
        .slice(0, 2400);

      const sources = extractGroundingSources(response);

      return res.json({
        ok: true,
        result: {
          query,
          summary: summary || text,
          lawsAndUpdates,
          sources,
          generatedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to complete live research request.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
      return res.status(status).json({ error: message });
    }
  });

  // --- AI Legal Information, Reporting Guidance & Navigation Assistant ---
  app.post('/api/assistant', async (req, res) => {
    const prompt = String(req.body?.message || '').trim();
    const useWebSearch = Boolean(req.body?.useWebSearch);
    if (prompt.length < 2 || prompt.length > 1000) {
      return res.status(400).json({ error: 'Message must be between 2 and 1000 characters.' });
    }

    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are the Civic Legal Information & Reporting Guidance Assistant for the South African "GBV & GCL Transparency and Accountability" platform (developed by PowerDevIntegrations).
Provide accurate, trauma-informed, clear guidance on South African frameworks:
- Domestic Violence Act (Act 116 of 1998 & Amendment Act 14 of 2021) — protection orders, SAPS Victim-Friendly Rooms, J88 medical forms
- POPIA (Act 4 of 2013) — personal information protection & Zero-Knowledge Anonymous Intake
- PAIA (Act 2 of 2000) — public procurement records access
- PRECCA (Prevention and Combating of Corrupt Activities Act) & Protected Disclosures Act (whistleblower protection)
- Emergency numbers: GBV Command Centre 0800 428 428 (*120*7867#), Platform Reporting Line 066 377 7844, Admin Desk 079 085 6376, SAPS 10111, IPID 012 399 0000.

Also remind the user you provide legal information (not formal attorney-client representation), and mention the single best platform module when helpful: [Anonymous Report], [Evidence Centre], [Accountability Metrics], [Community Feed], [Reels & Research], or [Live Chat].

User question: ${prompt}`,
        config: useWebSearch ? { tools: [{ googleSearch: {} }] } : undefined,
      });

      const text = (response.text || '').trim();
      const lower = text.toLowerCase();
      let suggestedView: string | undefined;
      if (lower.includes('anonymous report') || lower.includes('zero-knowledge')) suggestedView = 'report';
      else if (lower.includes('evidence centre')) suggestedView = 'evidence';
      else if (lower.includes('accountability')) suggestedView = 'metrics';
      else if (lower.includes('reels')) suggestedView = 'reels';
      else if (lower.includes('live chat')) suggestedView = 'chat';

      const sources = useWebSearch ? extractGroundingSources(response) : [];

      return res.json({
        ok: true,
        reply: {
          text,
          sources,
          suggestedView,
          createdAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach AI Legal Assistant.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
      return res.status(status).json({ error: message });
    }
  });

  // --- Strictly Organization-Private Admin Routes ---
  app.get('/api/admin/overview', requireOrgAdmin, (req: AuthedRequest, res) => {
    res.json({
      ok: true,
      currentAdmin: {
        email: req.verifiedUser?.email,
        role: req.orgRole?.role,
      },
      alerts: store.adminAlerts,
      moderationFlags: store.moderationFlags,
      orgRoles: store.orgRoles,
      auditLogs: store.auditLogs,
      signInLogs: store.signInLogs,
      workflows: store.workflows,
      governance: store.governance,
    });
  });

  app.post('/api/admin/alerts/read-all', requireOrgAdmin, (_req: AuthedRequest, res) => {
    store.adminAlerts = store.adminAlerts.map((a) => ({ ...a, read: true }));
    persistStore(store);
    res.json({ ok: true, alerts: store.adminAlerts });
  });

  app.patch('/api/admin/reports/:id', requireOrgAdmin, (req: AuthedRequest, res) => {
    const report = store.reports.find((r) => r.id === req.params.id);
    if (!report) {
      return res.status(404).json({ error: 'Report not found.' });
    }

    const nextStatus = req.body?.status as ReportStatus | undefined;
    const nextStage = req.body?.pipelineStage as PipelineStage | undefined;
    const nextTier = req.body?.factTier as FactTier | undefined;

    if (nextStatus && !VALID_STATUSES.has(nextStatus)) {
      return res.status(400).json({ error: 'Invalid status value.' });
    }
    if (nextStage && !VALID_PIPELINE.has(nextStage)) {
      return res.status(400).json({ error: 'Invalid pipeline stage.' });
    }
    if (nextTier && !VALID_FACT_TIERS.has(nextTier)) {
      return res.status(400).json({ error: 'Invalid fact tier.' });
    }

    const now = new Date();
    if (nextStatus) {
      const createdMs = new Date(report.createdAt).getTime();
      const elapsedHours = Math.max(0.5, Number(((now.getTime() - createdMs) / 3600000).toFixed(1)));
      report.status = nextStatus;
      if (report.responseHours === null || nextStatus === 'Resolved') {
        report.responseHours = elapsedHours;
      }
      report.pipelineStage = nextStage || derivePipelineStage(nextStatus, report.pipelineStage);
    } else if (nextStage) {
      report.pipelineStage = nextStage;
    }

    if (nextTier) {
      report.factTier = nextTier;
    }
    report.updatedAt = now.toISOString();

    if (req.body?.publishToEvidence) {
      const digest = crypto
        .createHash('sha256')
        .update(`${report.trackingCode}:${report.title}:${now.toISOString()}`)
        .digest('hex');
      const evidenceClass: EvidenceRecord['classification'] =
        report.factTier === 'Verified Official Finding'
          ? 'Verified Official Finding'
          : report.factTier === 'Under Investigation'
            ? 'Corroborated Document'
            : 'Allegation — Unverified';
      const ev: EvidenceRecord = {
        id: `ev-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        trackingCode: report.trackingCode,
        title: String(req.body?.evidenceTitle || report.title).slice(0, 180),
        summary: String(req.body?.evidenceSummary || report.publicSummary).slice(0, 1600),
        classification: evidenceClass,
        category: report.category,
        province: report.province,
        sourceRef: String(req.body?.sourceRef || `Admin Case Release · ${report.trackingCode}`).slice(0, 280),
        sha256Hash: digest,
        publishedBy: req.verifiedUser?.email || 'Organization Admin',
        timeline: [
          { date: report.createdAt.slice(0, 10), event: `Case submitted (${report.trackingCode}).` },
          {
            date: now.toISOString().slice(0, 10),
            event: `Published by Organization Desk as ${evidenceClass}.`,
          },
        ],
        createdAt: now.toISOString(),
      };
      store.evidence.unshift(ev);
      const wf3 = store.workflows.find((w) => w.id === 'wf-3' && w.enabled);
      if (wf3) {
        wf3.executionsCount += 1;
        wf3.lastTriggeredAt = now.toISOString();
      }
      broadcastEvent({ type: 'evidence:created', payload: ev });
    }

    recordAudit(
      req.verifiedUser?.email || 'admin',
      'ADMIN_CASE_UPDATED',
      `${report.trackingCode} -> status=${report.status}, stage=${report.pipelineStage}, tier=${report.factTier}`
    );
    persistStore(store);
    broadcastEvent({ type: 'report:updated', payload: report });
    broadcastMetrics();

    return res.json({ ok: true, report, evidence: store.evidence });
  });

  app.post('/api/admin/evidence', requireOrgAdmin, (req: AuthedRequest, res) => {
    const title = String(req.body?.title || '').trim();
    const summary = String(req.body?.summary || '').trim();
    const trackingCode = String(req.body?.trackingCode || 'PUBLIC-DOC').trim().toUpperCase().slice(0, 32);
    const sourceRef = String(req.body?.sourceRef || '').trim();
    const province: Province = VALID_PROVINCES.has(req.body?.province) ? req.body.province : 'National';
    const category: ReportCategory = VALID_REPORT_CATEGORIES.has(req.body?.category)
      ? req.body.category
      : 'Government Corruption';
    const classification: EvidenceRecord['classification'] =
      req.body?.classification === 'Verified Official Finding' ||
      req.body?.classification === 'Corroborated Document'
        ? req.body.classification
        : 'Allegation — Unverified';

    if (title.length < 4 || title.length > 180) {
      return res.status(400).json({ error: 'Evidence title must be between 4 and 180 characters.' });
    }
    if (summary.length < 10 || summary.length > 1600) {
      return res.status(400).json({ error: 'Evidence summary must be between 10 and 1600 characters.' });
    }

    const now = new Date().toISOString();
    const sha256Hash = crypto
      .createHash('sha256')
      .update(`${trackingCode}:${title}:${summary}:${now}`)
      .digest('hex');

    const record: EvidenceRecord = {
      id: `ev-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      trackingCode,
      title,
      summary,
      classification,
      category,
      province,
      sourceRef: sourceRef.slice(0, 280) || 'Organization Compliance Material Upload',
      externalUrl:
        typeof req.body?.externalUrl === 'string' && isSafeExternalHttpUrl(req.body.externalUrl)
          ? req.body.externalUrl.trim().slice(0, 512)
          : undefined,
      sha256Hash,
      publishedBy: req.verifiedUser?.email || 'Organization Admin',
      timeline: [{ date: now.slice(0, 10), event: `Material uploaded and hashed (${classification}).` }],
      createdAt: now,
    };

    store.evidence.unshift(record);
    recordAudit(
      req.verifiedUser?.email || 'admin',
      'EVIDENCE_MATERIAL_PUBLISHED',
      `${record.trackingCode}: ${record.title} (${record.classification})`
    );
    persistStore(store);
    broadcastEvent({ type: 'evidence:created', payload: record });

    return res.status(201).json({ ok: true, record });
  });

  app.post('/api/admin/moderation/:flagId', requireOrgAdmin, (req: AuthedRequest, res) => {
    const flag = store.moderationFlags.find((f) => f.id === req.params.flagId);
    if (!flag) {
      return res.status(404).json({ error: 'Moderation flag not found.' });
    }

    const action = req.body?.action as 'dismiss' | 'add_cw' | 'remove_post';
    const now = new Date().toISOString();

    if (action === 'add_cw') {
      flag.status = 'Content Warning Added';
      const post = store.posts.find((p) => p.id === flag.targetId);
      if (post) {
        post.contentWarning = String(
          req.body?.warningText || 'Moderator Content Warning: Sensitive civic or GBV testimony.'
        ).slice(0, 160);
        post.updatedAt = now;
        broadcastEvent({ type: 'post:updated', payload: post });
      }
    } else if (action === 'remove_post') {
      flag.status = 'Removed';
      const prevLen = store.posts.length;
      store.posts = store.posts.filter((p) => p.id !== flag.targetId);
      if (store.posts.length !== prevLen) {
        broadcastEvent({ type: 'post:removed', payload: { id: flag.targetId } });
      }
    } else {
      flag.status = 'Dismissed';
    }

    flag.updatedAt = now;
    recordAudit(
      req.verifiedUser?.email || 'admin',
      'MODERATION_ACTION',
      `Flag ${flag.id} -> ${flag.status} (target=${flag.targetId})`
    );
    persistStore(store);
    return res.json({ ok: true, flag, posts: store.posts });
  });

  app.post('/api/admin/roles', requireOrgAdmin, (req: AuthedRequest, res) => {
    const email = normalizeEmail(req.body?.email || '');
    const role = req.body?.role as OrgStaffRole;
    if (!isValidEmailAddress(email)) {
      return res.status(400).json({ error: 'A valid organization email address is required.' });
    }
    if (!VALID_ORG_ROLES.has(role)) {
      return res.status(400).json({ error: 'Invalid organization staff role.' });
    }

    const now = new Date().toISOString();
    const existing = store.orgRoles.find((r) => normalizeEmail(r.email) === email);
    if (existing) {
      existing.role = role;
      existing.active = true;
      existing.approvedBy = req.verifiedUser?.email || 'Organization Admin';
      existing.updatedAt = now;
    } else {
      store.orgRoles.push({
        id: `role-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        email,
        role,
        active: true,
        approvedBy: req.verifiedUser?.email || 'Organization Admin',
        createdAt: now,
        updatedAt: now,
      });
    }

    recordAudit(
      req.verifiedUser?.email || 'admin',
      'ORG_ROLE_APPROVED',
      `Approved ${email} with role ${role}`
    );
    persistStore(store);
    return res.status(201).json({ ok: true, orgRoles: store.orgRoles });
  });

  app.delete('/api/admin/roles/:email', requireOrgAdmin, (req: AuthedRequest, res) => {
    const email = normalizeEmail(decodeURIComponent(req.params.email || ''));
    if (BOOTSTRAP_ADMIN_EMAILS.has(email)) {
      return res.status(400).json({ error: 'Bootstrap organization super-admins cannot be revoked.' });
    }
    store.orgRoles = store.orgRoles.filter((r) => normalizeEmail(r.email) !== email);
    recordAudit(req.verifiedUser?.email || 'admin', 'ORG_ROLE_REVOKED', `Revoked access for ${email}`);
    persistStore(store);
    return res.json({ ok: true, orgRoles: store.orgRoles });
  });

  app.put('/api/admin/governance', requireOrgAdmin, (req: AuthedRequest, res) => {
    const body = req.body || {};
    const next: GovernanceConfig = {
      ...store.governance,
      popiaPolicyTitle: String(body.popiaPolicyTitle || store.governance.popiaPolicyTitle).slice(0, 180),
      popiaSummary: String(body.popiaSummary || store.governance.popiaSummary).slice(0, 2000),
      termsSummary: String(body.termsSummary || store.governance.termsSummary).slice(0, 2000),
      allegationNotice: String(body.allegationNotice || store.governance.allegationNotice).slice(0, 600),
      faqs: Array.isArray(body.faqs)
        ? body.faqs.slice(0, 12).map((f: { id?: string; question?: string; answer?: string }, i: number) => ({
            id: String(f.id || `faq-${i + 1}`).slice(0, 32),
            question: String(f.question || '').slice(0, 240),
            answer: String(f.answer || '').slice(0, 1000),
          }))
        : store.governance.faqs,
      updatedAt: new Date().toISOString(),
    };
    store.governance = next;
    recordAudit(
      req.verifiedUser?.email || 'admin',
      'GOVERNANCE_POLICY_UPDATED',
      'Updated POPIA privacy charter, terms, or platform FAQs.'
    );
    persistStore(store);
    broadcastEvent({ type: 'governance:updated', payload: next });
    return res.json({ ok: true, governance: next });
  });

  app.patch('/api/admin/workflows/:id', requireOrgAdmin, (req: AuthedRequest, res) => {
    const wf = store.workflows.find((w) => w.id === req.params.id);
    if (!wf) {
      return res.status(404).json({ error: 'Workflow rule not found.' });
    }
    wf.enabled = Boolean(req.body?.enabled);
    recordAudit(
      req.verifiedUser?.email || 'admin',
      'WORKFLOW_TOGGLED',
      `${wf.name} set to ${wf.enabled ? 'ENABLED' : 'PAUSED'}`
    );
    persistStore(store);
    return res.json({ ok: true, workflow: wf });
  });

  // --- Chat History REST fallback ---
  app.get('/api/chat/:channelId', (req, res) => {
    const channelId = req.params.channelId;
    const messages = store.chatMessages[channelId] || [];
    res.json({ channelId, messages });
  });

  app.post('/api/chat/:channelId/messages', (req, res) => {
    const channelId = req.params.channelId;
    if (!CHAT_CHANNELS.some((c) => c.id === channelId)) {
      return res.status(404).json({ error: 'Channel not found' });
    }
    const bodyText = String(req.body?.body || '').trim();
    if (bodyText.length < 1 || bodyText.length > 800) {
      return res.status(400).json({ error: 'Message must be 1 to 800 characters.' });
    }

    const msg: ChatMessage = {
      id: `msg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      channelId,
      senderId: String(req.body?.senderId || 'guest').slice(0, 64),
      senderName: String(req.body?.senderName || 'Citizen Observer').trim().slice(0, 80),
      senderRole: String(req.body?.senderRole || 'Citizen Observer').trim().slice(0, 60),
      body: bodyText,
      linkedTrackingCode:
        typeof req.body?.linkedTrackingCode === 'string'
          ? req.body.linkedTrackingCode.slice(0, 32)
          : undefined,
      reactions: {},
      createdAt: new Date().toISOString(),
    };

    if (!store.chatMessages[channelId]) {
      store.chatMessages[channelId] = [];
    }
    store.chatMessages[channelId].push(msg);
    if (store.chatMessages[channelId].length > 150) {
      store.chatMessages[channelId] = store.chatMessages[channelId].slice(-150);
    }
    persistStore(store);
    broadcastEvent({ type: 'chat:message', payload: msg }, channelId);
    return res.status(201).json({ ok: true, message: msg });
  });

  // --- Enterprise Media Data Pipeline & OAuth Connectors (/api/v1/media* + /auth/:provider/callback) ---
  registerMediaPipelineRoutes(app, {
    verifyToken: verifyFirebaseIdToken,
    isOrgAdminEmail: (email: string) => Boolean(getOrgRoleForEmail(email)),
  });
  registerSocialIntegrationRoutes(app);
  registerScamShieldRoutes(app);

  // --- Vite / Static Serving ---
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = `cli-${crypto.randomBytes(3).toString('hex')}`;
    clients.set(ws, {
      ws,
      clientId,
      displayName: 'Citizen Observer',
      channelId: 'general-civic',
    });
    broadcastPresence();

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as {
          type: string;
          payload?: Record<string, unknown>;
        };
        const clientMeta = clients.get(ws);
        if (!clientMeta) return;

        if (parsed.type === 'chat:join' && parsed.payload) {
          const nextChannel = String(parsed.payload.channelId || 'general-civic');
          const nextName = String(parsed.payload.displayName || clientMeta.displayName)
            .trim()
            .slice(0, 80);
          if (CHAT_CHANNELS.some((c) => c.id === nextChannel)) {
            clientMeta.channelId = nextChannel;
          }
          if (nextName) {
            clientMeta.displayName = nextName;
          }
          ws.send(
            JSON.stringify({
              type: 'chat:history',
              payload: {
                channelId: clientMeta.channelId,
                messages: store.chatMessages[clientMeta.channelId] || [],
              },
            })
          );
          broadcastPresence();
        } else if (parsed.type === 'chat:message' && parsed.payload) {
          const channelId = String(parsed.payload.channelId || clientMeta.channelId);
          if (!CHAT_CHANNELS.some((c) => c.id === channelId)) return;
          const bodyText = String(parsed.payload.body || '').trim();
          if (!bodyText || bodyText.length > 800) return;

          const message: ChatMessage = {
            id:
              typeof parsed.payload.id === 'string'
                ? parsed.payload.id.slice(0, 64)
                : `msg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            channelId,
            senderId: String(parsed.payload.senderId || clientMeta.clientId).slice(0, 64),
            senderName: String(parsed.payload.senderName || clientMeta.displayName)
              .trim()
              .slice(0, 80),
            senderRole: String(parsed.payload.senderRole || 'Citizen Observer').trim().slice(0, 60),
            body: bodyText,
            linkedTrackingCode:
              typeof parsed.payload.linkedTrackingCode === 'string'
                ? parsed.payload.linkedTrackingCode.slice(0, 32)
                : undefined,
            reactions: {},
            createdAt: new Date().toISOString(),
          };

          if (!store.chatMessages[channelId]) {
            store.chatMessages[channelId] = [];
          }
          if (!store.chatMessages[channelId].some((m) => m.id === message.id)) {
            store.chatMessages[channelId].push(message);
            if (store.chatMessages[channelId].length > 150) {
              store.chatMessages[channelId] = store.chatMessages[channelId].slice(-150);
            }
            persistStore(store);
            broadcastEvent({ type: 'chat:message', payload: message }, channelId);
          }
        } else if (parsed.type === 'chat:react' && parsed.payload) {
          const channelId = String(parsed.payload.channelId || clientMeta.channelId);
          const messageId = String(parsed.payload.messageId || '');
          const key = String(parsed.payload.key || '1').slice(0, 16);
          const msg = (store.chatMessages[channelId] || []).find((m) => m.id === messageId);
          if (msg) {
            msg.reactions[key] = (msg.reactions[key] || 0) + 1;
            persistStore(store);
            broadcastEvent({ type: 'chat:message_updated', payload: msg }, channelId);
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      broadcastPresence();
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`GBV & GCL Transparency server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
