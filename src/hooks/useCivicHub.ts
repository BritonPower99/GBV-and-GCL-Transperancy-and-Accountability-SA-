import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AccountabilityMetrics,
  AdminAlert,
  AuditLog,
  ChatMessage,
  CivicPost,
  EncryptedPayload,
  EvidenceRecord,
  FactClassification,
  FactTier,
  GovernanceConfig,
  IncidentReport,
  ModerationFlag,
  OrgRole,
  OrgStaffRole,
  PipelineStage,
  Province,
  ReportCategory,
  ReportStatus,
  ReportUrgency,
  ResearchResult,
  SignInLog,
  WorkflowRule,
} from '../types/civic';
import { computeAccountabilityMetrics } from '../utils/metrics';
import { CHAT_CHANNELS, SEED_GOVERNANCE } from '../data/seedData';

export interface PresenceInfo {
  onlineCount: number;
  channelCounts: Record<string, number>;
  participants: Array<{ clientId: string; displayName: string; channelId: string }>;
}

export interface AdminOverviewData {
  currentAdmin: { email?: string; role?: string };
  alerts: AdminAlert[];
  moderationFlags: ModerationFlag[];
  orgRoles: OrgRole[];
  auditLogs: AuditLog[];
  signInLogs: SignInLog[];
  workflows: WorkflowRule[];
  governance: GovernanceConfig;
}

export function useCivicHub(displayName: string, isOrgAdmin: boolean, idToken: string | null) {
  const [posts, setPosts] = useState<CivicPost[]>([]);
  const [reports, setReports] = useState<IncidentReport[]>([]);
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [governance, setGovernance] = useState<GovernanceConfig>(SEED_GOVERNANCE);
  const [liveAlerts, setLiveAlerts] = useState<AdminAlert[]>([]);
  const [serverMetrics, setServerMetrics] = useState<AccountabilityMetrics | null>(null);
  const [chatByChannel, setChatByChannel] = useState<Record<string, ChatMessage[]>>({});
  const [activeChannel, setActiveChannel] = useState<string>(CHAT_CHANNELS[0].id);
  const [presence, setPresence] = useState<PresenceInfo>({
    onlineCount: 1,
    channelCounts: {},
    participants: [],
  });
  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const activeChannelRef = useRef(activeChannel);
  const displayNameRef = useRef(displayName);
  const isOrgAdminRef = useRef(isOrgAdmin);
  activeChannelRef.current = activeChannel;
  displayNameRef.current = displayName;
  isOrgAdminRef.current = isOrgAdmin;

  // Initial REST hydration
  const fetchInitialData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [postsRes, reportsRes, evidenceRes, govRes, chatRes] = await Promise.all([
        fetch('/api/posts'),
        fetch('/api/reports'),
        fetch('/api/evidence'),
        fetch('/api/governance'),
        fetch(`/api/chat/${activeChannelRef.current}`),
      ]);

      if (!postsRes.ok || !reportsRes.ok) {
        throw new Error('Failed to load civic records from server.');
      }

      const postsJson = (await postsRes.json()) as { posts: CivicPost[] };
      const reportsJson = (await reportsRes.json()) as { reports: IncidentReport[] };
      setPosts(postsJson.posts || []);
      setReports(reportsJson.reports || []);

      if (evidenceRes.ok) {
        const evJson = (await evidenceRes.json()) as { evidence: EvidenceRecord[] };
        setEvidence(evJson.evidence || []);
      }
      if (govRes.ok) {
        const govJson = (await govRes.json()) as { governance: GovernanceConfig };
        if (govJson.governance) setGovernance(govJson.governance);
      }
      if (chatRes.ok) {
        const chatJson = (await chatRes.json()) as { channelId: string; messages: ChatMessage[] };
        setChatByChannel((prev) => ({
          ...prev,
          [chatJson.channelId]: chatJson.messages || [],
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach civic server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  // Real-time WebSocket connection
  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.addEventListener('open', () => {
        setWsConnected(true);
        socket.send(
          JSON.stringify({
            type: 'chat:join',
            payload: {
              channelId: activeChannelRef.current,
              displayName: displayNameRef.current,
            },
          })
        );
      });

      socket.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(event.data as string) as { type: string; payload: unknown };
          if (msg.type === 'post:created') {
            const incoming = msg.payload as CivicPost;
            setPosts((prev) => (prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]));
          } else if (msg.type === 'post:updated') {
            const updated = msg.payload as CivicPost;
            setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          } else if (msg.type === 'post:removed') {
            const removed = msg.payload as { id: string };
            setPosts((prev) => prev.filter((p) => p.id !== removed.id));
          } else if (msg.type === 'report:created') {
            const incoming = msg.payload as IncidentReport;
            setReports((prev) => (prev.some((r) => r.id === incoming.id) ? prev : [incoming, ...prev]));
          } else if (msg.type === 'report:updated') {
            const updated = msg.payload as IncidentReport;
            setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          } else if (msg.type === 'evidence:created') {
            const incoming = msg.payload as EvidenceRecord;
            setEvidence((prev) =>
              prev.some((e) => e.id === incoming.id) ? prev : [incoming, ...prev]
            );
          } else if (msg.type === 'governance:updated') {
            setGovernance(msg.payload as GovernanceConfig);
          } else if (msg.type === 'admin:alert') {
            const alert = msg.payload as AdminAlert;
            if (isOrgAdminRef.current) {
              setLiveAlerts((prev) =>
                prev.some((a) => a.id === alert.id) ? prev : [alert, ...prev]
              );
              if (
                typeof Notification !== 'undefined' &&
                Notification.permission === 'granted'
              ) {
                new Notification(alert.title, { body: alert.summary });
              }
            }
          } else if (msg.type === 'metrics:updated') {
            setServerMetrics(msg.payload as AccountabilityMetrics);
          } else if (msg.type === 'chat:presence') {
            setPresence(msg.payload as PresenceInfo);
          } else if (msg.type === 'chat:history') {
            const hist = msg.payload as { channelId: string; messages: ChatMessage[] };
            setChatByChannel((prev) => ({ ...prev, [hist.channelId]: hist.messages || [] }));
          } else if (msg.type === 'chat:message') {
            const incoming = msg.payload as ChatMessage;
            setChatByChannel((prev) => {
              const list = prev[incoming.channelId] || [];
              if (list.some((m) => m.id === incoming.id)) return prev;
              return { ...prev, [incoming.channelId]: [...list, incoming] };
            });
          } else if (msg.type === 'chat:message_updated') {
            const updated = msg.payload as ChatMessage;
            setChatByChannel((prev) => {
              const list = prev[updated.channelId] || [];
              return {
                ...prev,
                [updated.channelId]: list.map((m) => (m.id === updated.id ? updated : m)),
              };
            });
          }
        } catch {
          // ignore malformed messages
        }
      });

      socket.addEventListener('close', () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      });
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const switchChannel = useCallback(async (channelId: string) => {
    setActiveChannel(channelId);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'chat:join',
          payload: { channelId, displayName: displayNameRef.current },
        })
      );
    } else {
      const res = await fetch(`/api/chat/${channelId}`);
      if (res.ok) {
        const data = (await res.json()) as { channelId: string; messages: ChatMessage[] };
        setChatByChannel((prev) => ({ ...prev, [channelId]: data.messages || [] }));
      }
    }
  }, []);

  const createPost = useCallback(
    async (payload: {
      authorId: string;
      authorName: string;
      authorRole: string;
      authorAvatar?: string;
      isAnonymous: boolean;
      category: CivicPost['category'];
      province: Province;
      title: string;
      content: string;
      mediaType: 'text' | 'image' | 'reel' | 'audio';
      mediaUrl?: string;
      externalVideoUrl?: string;
      audioDurationSec?: number;
      reelDurationSec?: number;
      reelCaptions?: string[];
      factClassification?: FactClassification;
      contentWarning?: string;
    }) => {
      const res = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; post?: CivicPost; error?: string };
      if (!res.ok || !data.post) {
        throw new Error(data.error || 'Could not publish post.');
      }
      setPosts((prev) => (prev.some((p) => p.id === data.post!.id) ? prev : [data.post!, ...prev]));
      return data.post;
    },
    []
  );

  const reactToPost = useCallback(async (postId: string, type: 'like' | 'solidarity', active: boolean) => {
    const res = await fetch(`/api/posts/${postId}/react`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, active }),
    });
    const data = (await res.json()) as { post?: CivicPost };
    if (res.ok && data.post) {
      setPosts((prev) => prev.map((p) => (p.id === postId ? data.post! : p)));
    }
  }, []);

  const sharePost = useCallback(async (postId: string) => {
    const res = await fetch(`/api/posts/${postId}/share`, { method: 'POST' });
    const data = (await res.json()) as { post?: CivicPost };
    if (res.ok && data.post) {
      setPosts((prev) => prev.map((p) => (p.id === postId ? data.post! : p)));
    }
  }, []);

  const addComment = useCallback(
    async (
      postId: string,
      payload: {
        authorId: string;
        authorName: string;
        authorRole: string;
        isAnonymous: boolean;
        body: string;
      }
    ) => {
      const res = await fetch(`/api/posts/${postId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { post?: CivicPost; error?: string };
      if (!res.ok || !data.post) {
        throw new Error(data.error || 'Could not add comment.');
      }
      setPosts((prev) => prev.map((p) => (p.id === postId ? data.post! : p)));
      return data.post;
    },
    []
  );

  const flagContent = useCallback(
    async (payload: {
      targetId: string;
      targetType: 'post' | 'comment' | 'report';
      targetTitle: string;
      reason: string;
      reporterId: string;
      reporterName: string;
    }) => {
      const res = await fetch('/api/moderation/flag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to submit moderation report.');
      }
      return data;
    },
    []
  );

  const submitAnonymousReport = useCallback(
    async (payload: {
      trackingCode: string;
      zkCommitment: string;
      isAnonymous: boolean;
      isZeroKnowledge: boolean;
      category: ReportCategory;
      urgency: ReportUrgency;
      province: Province;
      municipality: string;
      title: string;
      publicSummary: string;
      encryptedDetails?: EncryptedPayload;
    }) => {
      const res = await fetch('/api/anonymous-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; report?: IncidentReport; error?: string };
      if (!res.ok || !data.report) {
        throw new Error(data.error || 'Failed to submit anonymous report.');
      }
      setReports((prev) => (prev.some((r) => r.id === data.report!.id) ? prev : [data.report!, ...prev]));
      return data.report;
    },
    []
  );

  const updateReportStatus = useCallback(async (reportId: string, status: ReportStatus) => {
    const res = await fetch(`/api/reports/${reportId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = (await res.json()) as { report?: IncidentReport; error?: string };
    if (!res.ok || !data.report) {
      throw new Error(data.error || 'Failed to update report status.');
    }
    setReports((prev) => prev.map((r) => (r.id === reportId ? data.report! : r)));
    return data.report;
  }, []);

  const sendChatMessage = useCallback(
    async (payload: {
      channelId: string;
      senderId: string;
      senderName: string;
      senderRole: string;
      body: string;
      linkedTrackingCode?: string;
    }) => {
      const clientMsgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'chat:message',
            payload: { id: clientMsgId, ...payload },
          })
        );
        return;
      }

      const res = await fetch(`/api/chat/${payload.channelId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { message?: ChatMessage; error?: string };
      if (!res.ok || !data.message) {
        throw new Error(data.error || 'Failed to send message.');
      }
      setChatByChannel((prev) => {
        const list = prev[payload.channelId] || [];
        if (list.some((m) => m.id === data.message!.id)) return prev;
        return { ...prev, [payload.channelId]: [...list, data.message!] };
      });
    },
    []
  );

  const reactToChatMessage = useCallback((channelId: string, messageId: string, key = '1') => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'chat:react',
          payload: { channelId, messageId, key },
        })
      );
    }
  }, []);

  const runResearch = useCallback(async (query: string, focus?: string): Promise<ResearchResult> => {
    const res = await fetch('/api/research', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, focus }),
    });
    const data = (await res.json()) as { result?: ResearchResult; error?: string };
    if (!res.ok || !data.result) {
      throw new Error(data.error || 'Deep Search request failed.');
    }
    return data.result;
  }, []);

  const askAssistant = useCallback(
    async (
      message: string,
      useWebSearch = false
    ): Promise<{ text: string; sources: ResearchResult['sources']; suggestedView?: string; createdAt: string }> => {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, useWebSearch }),
      });
      const data = (await res.json()) as {
        reply?: { text: string; sources: ResearchResult['sources']; suggestedView?: string; createdAt: string };
        error?: string;
      };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'AI Legal Assistant request failed.');
      }
      return data.reply;
    },
    []
  );

  // --- Admin-only API Helpers ---
  const adminHeaders = useCallback(() => {
    if (!idToken) throw new Error('Organization authentication token is missing.');
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    };
  }, [idToken]);

  const fetchAdminOverview = useCallback(async (): Promise<AdminOverviewData> => {
    const res = await fetch('/api/admin/overview', { headers: adminHeaders() });
    const data = (await res.json()) as AdminOverviewData & { error?: string };
    if (!res.ok) throw new Error(data.error || 'Unable to load organization dashboard.');
    setLiveAlerts(data.alerts || []);
    return data;
  }, [adminHeaders]);

  const adminUpdateReport = useCallback(
    async (
      reportId: string,
      payload: {
        status?: ReportStatus;
        pipelineStage?: PipelineStage;
        factTier?: FactTier;
        publishToEvidence?: boolean;
        evidenceTitle?: string;
        evidenceSummary?: string;
        sourceRef?: string;
      }
    ) => {
      const res = await fetch(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        headers: adminHeaders(),
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        report?: IncidentReport;
        evidence?: EvidenceRecord[];
        error?: string;
      };
      if (!res.ok || !data.report) throw new Error(data.error || 'Failed to update case.');
      setReports((prev) => prev.map((r) => (r.id === reportId ? data.report! : r)));
      if (data.evidence) setEvidence(data.evidence);
      return data.report;
    },
    [adminHeaders]
  );

  const adminPublishEvidence = useCallback(
    async (payload: {
      trackingCode: string;
      title: string;
      summary: string;
      classification: EvidenceRecord['classification'];
      category: ReportCategory;
      province: Province;
      sourceRef: string;
      externalUrl?: string;
    }) => {
      const res = await fetch('/api/admin/evidence', {
        method: 'POST',
        headers: adminHeaders(),
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { record?: EvidenceRecord; error?: string };
      if (!res.ok || !data.record) throw new Error(data.error || 'Failed to publish evidence.');
      setEvidence((prev) => (prev.some((e) => e.id === data.record!.id) ? prev : [data.record!, ...prev]));
      return data.record;
    },
    [adminHeaders]
  );

  const adminModerateFlag = useCallback(
    async (flagId: string, action: 'dismiss' | 'add_cw' | 'remove_post', warningText?: string) => {
      const res = await fetch(`/api/admin/moderation/${flagId}`, {
        method: 'POST',
        headers: adminHeaders(),
        body: JSON.stringify({ action, warningText }),
      });
      const data = (await res.json()) as { flag?: ModerationFlag; posts?: CivicPost[]; error?: string };
      if (!res.ok || !data.flag) throw new Error(data.error || 'Moderation action failed.');
      if (data.posts) setPosts(data.posts);
      return data.flag;
    },
    [adminHeaders]
  );

  const adminApproveRole = useCallback(
    async (email: string, role: OrgStaffRole) => {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        headers: adminHeaders(),
        body: JSON.stringify({ email, role }),
      });
      const data = (await res.json()) as { orgRoles?: OrgRole[]; error?: string };
      if (!res.ok || !data.orgRoles) throw new Error(data.error || 'Unable to approve email role.');
      return data.orgRoles;
    },
    [adminHeaders]
  );

  const adminRevokeRole = useCallback(
    async (email: string) => {
      const res = await fetch(`/api/admin/roles/${encodeURIComponent(email)}`, {
        method: 'DELETE',
        headers: adminHeaders(),
      });
      const data = (await res.json()) as { orgRoles?: OrgRole[]; error?: string };
      if (!res.ok || !data.orgRoles) throw new Error(data.error || 'Unable to revoke email role.');
      return data.orgRoles;
    },
    [adminHeaders]
  );

  const adminUpdateGovernance = useCallback(
    async (payload: Partial<GovernanceConfig>) => {
      const res = await fetch('/api/admin/governance', {
        method: 'PUT',
        headers: adminHeaders(),
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { governance?: GovernanceConfig; error?: string };
      if (!res.ok || !data.governance) throw new Error(data.error || 'Unable to update governance.');
      setGovernance(data.governance);
      return data.governance;
    },
    [adminHeaders]
  );

  const adminToggleWorkflow = useCallback(
    async (id: string, enabled: boolean) => {
      const res = await fetch(`/api/admin/workflows/${id}`, {
        method: 'PATCH',
        headers: adminHeaders(),
        body: JSON.stringify({ enabled }),
      });
      const data = (await res.json()) as { workflow?: WorkflowRule; error?: string };
      if (!res.ok || !data.workflow) throw new Error(data.error || 'Unable to update workflow.');
      return data.workflow;
    },
    [adminHeaders]
  );

  const markAllAlertsRead = useCallback(async () => {
    setLiveAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
    if (!idToken) return;
    await fetch('/api/admin/alerts/read-all', {
      method: 'POST',
      headers: adminHeaders(),
    }).catch(() => undefined);
  }, [adminHeaders, idToken]);

  const metrics = useMemo(() => {
    if (serverMetrics && serverMetrics.totalReports === reports.length) {
      return serverMetrics;
    }
    return computeAccountabilityMetrics(reports);
  }, [reports, serverMetrics]);

  const unreadAlertsCount = useMemo(
    () => (isOrgAdmin ? liveAlerts.filter((a) => !a.read).length : 0),
    [isOrgAdmin, liveAlerts]
  );

  return {
    posts,
    reports,
    evidence,
    governance,
    liveAlerts,
    unreadAlertsCount,
    metrics,
    chatByChannel,
    activeChannel,
    presence,
    wsConnected,
    loading,
    error,
    fetchInitialData,
    switchChannel,
    createPost,
    reactToPost,
    sharePost,
    addComment,
    flagContent,
    submitAnonymousReport,
    updateReportStatus,
    sendChatMessage,
    reactToChatMessage,
    runResearch,
    askAssistant,
    fetchAdminOverview,
    adminUpdateReport,
    adminPublishEvidence,
    adminModerateFlag,
    adminApproveRole,
    adminRevokeRole,
    adminUpdateGovernance,
    adminToggleWorkflow,
    markAllAlertsRead,
  };
}
