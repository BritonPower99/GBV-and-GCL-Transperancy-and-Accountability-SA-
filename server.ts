import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  CHAT_CHANNELS,
  SEED_CHAT_MESSAGES,
  SEED_POSTS,
  SEED_REPORTS,
} from './src/data/seedData';
import type {
  ChatMessage,
  CivicPost,
  EncryptedPayload,
  IncidentReport,
  PostComment,
  Province,
  ReportCategory,
  ReportStatus,
  ReportUrgency,
} from './src/types/civic';
import { computeAccountabilityMetrics } from './src/utils/metrics';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Lightweight local persistence so server-side state survives page reloads cleanly
const DATA_DIR = path.join(__dirname, '.data');
const STORE_FILE = path.join(DATA_DIR, 'civic_store.json');

interface CivicStore {
  posts: CivicPost[];
  reports: IncidentReport[];
  chatMessages: Record<string, ChatMessage[]>;
}

function loadInitialStore(): CivicStore {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CivicStore>;
      if (Array.isArray(parsed.posts) && Array.isArray(parsed.reports) && parsed.chatMessages) {
        return {
          posts: parsed.posts,
          reports: parsed.reports,
          chatMessages: parsed.chatMessages,
        };
      }
    }
  } catch {
    // Fall back to deterministic seed state
  }
  return {
    posts: structuredClone(SEED_POSTS),
    reports: structuredClone(SEED_REPORTS),
    chatMessages: structuredClone(SEED_CHAT_MESSAGES),
  };
}

function persistStore(store: CivicStore): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist local store:', err instanceof Error ? err.message : String(err));
  }
}

const store = loadInitialStore();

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

async function startServer(): Promise<void> {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'GBV & GCL Transparency and Accountability',
      postsCount: store.posts.length,
      reportsCount: store.reports.length,
      wsClients: clients.size,
      timestamp: new Date().toISOString(),
    });
  });

  // --- Social Feed & Reels ---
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
    const mediaType = body.mediaType === 'image' || body.mediaType === 'reel' ? body.mediaType : 'text';
    const now = new Date().toISOString();

    const newPost: CivicPost = {
      id: `post-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      authorId: isAnonymous ? `anon-${crypto.randomBytes(3).toString('hex')}` : String(body.authorId || 'citizen-observer').slice(0, 64),
      authorName: isAnonymous ? 'Anonymous Whistleblower' : String(body.authorName || 'Citizen Observer').trim().slice(0, 80),
      authorRole: isAnonymous ? 'Protected Reporter' : String(body.authorRole || 'Citizen Observer').trim().slice(0, 60),
      authorAvatar: isAnonymous ? undefined : (typeof body.authorAvatar === 'string' ? body.authorAvatar.slice(0, 512) : undefined),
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
      mediaUrl: typeof body.mediaUrl === 'string' && body.mediaUrl.trim() ? body.mediaUrl.trim().slice(0, 512) : undefined,
      reelDurationSec: mediaType === 'reel' ? Number(body.reelDurationSec || 24) : undefined,
      reelCaptions: Array.isArray(body.reelCaptions) ? body.reelCaptions.slice(0, 8).map((c: unknown) => String(c).slice(0, 140)) : undefined,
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
      authorName: isAnonymous ? 'Anonymous Observer' : String(req.body?.authorName || 'Citizen Observer').trim().slice(0, 80),
      authorRole: isAnonymous ? 'Protected Reporter' : String(req.body?.authorRole || 'Citizen Observer').trim().slice(0, 60),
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
    const trackingCode = String(body.trackingCode || `ANON-${crypto.randomBytes(3).toString('hex').toUpperCase()}`)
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
      publicSummary: publicSummary.slice(0, 280) || 'Zero-knowledge encrypted incident filed for civic oversight.',
      encryptedDetails,
      status: 'Submitted',
      responseHours: null,
      followUpNotes: [],
      createdAt: now,
      updatedAt: now,
    };

    store.reports.unshift(report);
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
    if (report.responseHours === null) {
      report.responseHours = elapsedHours;
    } else if (nextStatus === 'Resolved') {
      report.responseHours = elapsedHours;
    }
    report.updatedAt = now.toISOString();

    persistStore(store);
    broadcastEvent({ type: 'report:updated', payload: report });
    broadcastMetrics();
    return res.json({ ok: true, report });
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
      linkedTrackingCode: typeof req.body?.linkedTrackingCode === 'string' ? req.body.linkedTrackingCode.slice(0, 32) : undefined,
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
        const parsed = JSON.parse(raw.toString()) as { type: string; payload?: Record<string, unknown> };
        const clientMeta = clients.get(ws);
        if (!clientMeta) return;

        if (parsed.type === 'chat:join' && parsed.payload) {
          const nextChannel = String(parsed.payload.channelId || 'general-civic');
          const nextName = String(parsed.payload.displayName || clientMeta.displayName).trim().slice(0, 80);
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
            id: typeof parsed.payload.id === 'string' ? parsed.payload.id.slice(0, 64) : `msg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            channelId,
            senderId: String(parsed.payload.senderId || clientMeta.clientId).slice(0, 64),
            senderName: String(parsed.payload.senderName || clientMeta.displayName).trim().slice(0, 80),
            senderRole: String(parsed.payload.senderRole || 'Citizen Observer').trim().slice(0, 60),
            body: bodyText,
            linkedTrackingCode: typeof parsed.payload.linkedTrackingCode === 'string' ? parsed.payload.linkedTrackingCode.slice(0, 32) : undefined,
            reactions: {},
            createdAt: new Date().toISOString(),
          };

          if (!store.chatMessages[channelId]) {
            store.chatMessages[channelId] = [];
          }
          // Idempotent create guard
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
