import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  CheckCircle2,
  FilePlus2,
  Lock,
  LogIn,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Workflow,
} from 'lucide-react';
import {
  PIPELINE_STAGES,
  PROVINCES,
  REPORT_CATEGORIES,
  type EvidenceRecord,
  type FactTier,
  type GovernanceConfig,
  type IncidentReport,
  type OrgStaffRole,
  type PipelineStage,
  type Province,
  type ReportCategory,
  type ReportStatus,
} from '../types/civic';
import { useAuth } from '../contexts/AuthContext';
import type { AdminOverviewData } from '../hooks/useCivicHub';
import { MediaPipelineAdminPanel } from './admin/MediaPipelineAdminPanel';

interface AdminDashboardViewProps {
  reports: IncidentReport[];
  governance: GovernanceConfig;
  unreadAlertsCount: number;
  onFetchOverview: () => Promise<AdminOverviewData>;
  onUpdateReport: (
    reportId: string,
    payload: {
      status?: ReportStatus;
      pipelineStage?: PipelineStage;
      factTier?: FactTier;
      publishToEvidence?: boolean;
    }
  ) => Promise<IncidentReport>;
  onPublishEvidence: (payload: {
    trackingCode: string;
    title: string;
    summary: string;
    classification: EvidenceRecord['classification'];
    category: ReportCategory;
    province: Province;
    sourceRef: string;
    externalUrl?: string;
  }) => Promise<EvidenceRecord>;
  onModerateFlag: (
    flagId: string,
    action: 'dismiss' | 'add_cw' | 'remove_post',
    warningText?: string
  ) => Promise<unknown>;
  onApproveRole: (email: string, role: OrgStaffRole) => Promise<AdminOverviewData['orgRoles']>;
  onRevokeRole: (email: string) => Promise<AdminOverviewData['orgRoles']>;
  onUpdateGovernance: (payload: Partial<GovernanceConfig>) => Promise<GovernanceConfig>;
  onToggleWorkflow: (id: string, enabled: boolean) => Promise<unknown>;
  onMarkAlertsRead: () => Promise<void>;
}

export function AdminDashboardView({
  reports,
  governance,
  unreadAlertsCount,
  onFetchOverview,
  onUpdateReport,
  onPublishEvidence,
  onModerateFlag,
  onApproveRole,
  onRevokeRole,
  onUpdateGovernance,
  onToggleWorkflow,
  onMarkAlertsRead,
}: AdminDashboardViewProps) {
  const { firebaseUser, isOrgAdmin, orgRoleName, signInWithGoogle } = useAuth();

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    'triage' | 'moderation' | 'media_pipeline' | 'materials' | 'roles' | 'workflows'
  >('triage');
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  // Material Upload state
  const [evCode, setEvCode] = useState('PUBLIC-DOC');
  const [evTitle, setEvTitle] = useState('');
  const [evSummary, setEvSummary] = useState('');
  const [evClass, setEvClass] = useState<EvidenceRecord['classification']>('Verified Official Finding');
  const [evCat, setEvCat] = useState<ReportCategory>('Government Corruption');
  const [evProv, setEvProv] = useState<Province>('National');
  const [evSourceRef, setEvSourceRef] = useState('');
  const [evUrl, setEvUrl] = useState('');

  // Governance / POPIA editor state
  const [popiaSummary, setPopiaSummary] = useState(governance.popiaSummary);
  const [termsSummary, setTermsSummary] = useState(governance.termsSummary);
  const [allegationNotice, setAllegationNotice] = useState(governance.allegationNotice);
  const [govSavedMsg, setGovSavedMsg] = useState<string | null>(null);

  // Role approval form
  const [newRoleEmail, setNewRoleEmail] = useState('');
  const [newRoleType, setNewRoleType] = useState<OrgStaffRole>('Case Analyst');

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await onFetchOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlock Organization Admin Desk.');
      setOverview(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (firebaseUser && isOrgAdmin) {
      void loadOverview();
    } else {
      setOverview(null);
    }
  }, [firebaseUser?.uid, isOrgAdmin]);

  const handleEnableBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
  };

  // Strict Organization-Private Lock Screen when not authorized
  if (!firebaseUser || !isOrgAdmin || !overview) {
    return (
      <div className="max-w-2xl mx-auto py-8">
        <div
          data-testid="admin-private-lock"
          className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/35 bg-white dark:bg-[#12141A] p-8 text-center space-y-5"
        >
          <div className="mx-auto w-14 h-14 rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#D4AF37] flex items-center justify-center">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <div className="text-xs font-mono uppercase tracking-widest text-amber-700 dark:text-[#D4AF37]">
              Organization-Private Access Control
            </div>
            <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA]">
              Restricted to Approved Organization Staff
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed max-w-lg mx-auto">
              Case triage, material publishing, POPIA policy configuration, moderation controls, and audit logs are strictly limited to organization-approved Google email accounts.
            </p>
          </div>

          {firebaseUser ? (
            <div className="p-4 rounded-lg border border-rose-500/30 bg-rose-50 dark:bg-rose-950/25 text-xs text-rose-800 dark:text-rose-200 space-y-1">
              <div className="font-semibold">
                Signed in as: <span className="font-mono">{firebaseUser.email}</span>
              </div>
              <div>
                {loading
                  ? 'Verifying organization clearance...'
                  : error || 'This email address has not been approved in the Organization Role Registry.'}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign in with Organization Google Account</span>
            </button>
          )}

          <div className="pt-4 border-t border-stone-200 dark:border-white/10 text-xs text-stone-500 dark:text-stone-400 space-y-1">
            <div>
              {governance.powerDevCredit.studio} · {governance.powerDevCredit.established}
            </div>
            <div className="font-mono">
              Admin Desk: {governance.powerDevCredit.adminDeskPhone} · {governance.powerDevCredit.email}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Push Alerts Strip */}
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/35 bg-white dark:bg-[#12141A] p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-[#10B981] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>Organization Admin Desk · {orgRoleName || overview.currentAdmin.role}</span>
            </div>
            <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA] mt-1">
              Moderation, Case Triage &amp; Governance
            </h1>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Authenticated as <span className="font-mono">{overview.currentAdmin.email}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={handleEnableBrowserNotifications}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-emerald-500/40 text-emerald-800 dark:text-[#10B981] cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Enable Push Alerts</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void onMarkAlertsRead().then(loadOverview)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#D4AF37] text-[#090A0D] cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Alerts ({unreadAlertsCount} unread)</span>
            </button>
          </div>
        </div>

        {/* Live Push Alerts Inbox */}
        {overview.alerts.length > 0 && (
          <div className="border-t border-stone-200 dark:border-white/10 pt-3 space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-amber-800 dark:text-[#D4AF37]">
              Recent Live GBV / GCL &amp; Moderation Push Notifications
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {overview.alerts.slice(0, 4).map((alert) => (
                <div
                  key={alert.id}
                  className="p-3 rounded-lg border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-[#090A0D] text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-stone-900 dark:text-[#F4F1EA] truncate">
                      {alert.title}
                    </span>
                    <span className="font-mono text-[10px] text-emerald-700 dark:text-[#10B981] shrink-0">
                      {alert.urgency || alert.kind}
                    </span>
                  </div>
                  <p className="text-stone-600 dark:text-stone-400 truncate">{alert.summary}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-stone-100 dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-lg overflow-x-auto">
        {(
          [
            { id: 'triage', label: 'Case Triage & Publishing' },
            { id: 'moderation', label: `Moderation Queue (${overview.moderationFlags.filter((f) => f.status === 'Open').length})` },
            { id: 'media_pipeline', label: 'Media Pipeline & Connectors' },
            { id: 'materials', label: 'Material Uploads & POPIA/FAQ' },
            { id: 'roles', label: 'Org Email Roles' },
            { id: 'workflows', label: 'Sign-In Analytics & Audit Logs' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white dark:bg-[#181B23] text-stone-900 dark:text-[#D4AF37]'
                : 'text-stone-600 dark:text-stone-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: CASE TRIAGE & PUBLISHING */}
      {activeTab === 'triage' && (
        <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
          <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
            Case Status, Pipeline Progression &amp; Evidence Publishing ({reports.length})
          </h2>
          <div className="space-y-3 divide-y divide-stone-200 dark:divide-white/10">
            {reports.map((rep) => (
              <div key={rep.id} className="pt-3 first:pt-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-amber-700 dark:text-[#D4AF37]">
                    {rep.trackingCode} · {rep.province} · {rep.category}
                  </div>
                  <div className="text-sm font-semibold text-stone-900 dark:text-[#F4F1EA]">
                    {rep.title}
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    Fact Tier: <span className="font-mono">{rep.factTier}</span> · Stage:{' '}
                    <span className="font-mono">{rep.pipelineStage}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    aria-label={`Admin status ${rep.trackingCode}`}
                    value={rep.status}
                    onChange={(e) =>
                      void onUpdateReport(rep.id, { status: e.target.value as ReportStatus })
                    }
                    className="px-2.5 py-1.5 text-xs rounded border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                  >
                    <option value="Submitted">Submitted</option>
                    <option value="Under Review">Under Review</option>
                    <option value="Escalated">Escalated</option>
                    <option value="Resolved">Resolved</option>
                  </select>

                  <select
                    aria-label={`Pipeline stage ${rep.trackingCode}`}
                    value={rep.pipelineStage}
                    onChange={(e) =>
                      void onUpdateReport(rep.id, { pipelineStage: e.target.value as PipelineStage })
                    }
                    className="px-2.5 py-1.5 text-xs rounded border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                  >
                    {PIPELINE_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={`Fact tier ${rep.trackingCode}`}
                    value={rep.factTier}
                    onChange={(e) =>
                      void onUpdateReport(rep.id, { factTier: e.target.value as FactTier })
                    }
                    className="px-2.5 py-1.5 text-xs rounded border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                  >
                    <option value="Allegation (Unverified)">Allegation (Unverified)</option>
                    <option value="Under Investigation">Under Investigation</option>
                    <option value="Verified Official Finding">Verified Official Finding</option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateReport(rep.id, {
                        factTier: 'Verified Official Finding',
                        pipelineStage: 'Published Update',
                        publishToEvidence: true,
                      }).then(loadOverview)
                    }
                    className="px-3 py-1.5 text-xs font-semibold rounded bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer"
                  >
                    Publish Finding
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: MODERATION & ABUSE QUEUE */}
      {activeTab === 'moderation' && (
        <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
          <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#D4AF37]" />
            <span>Community Abuse &amp; Moderation Queue</span>
          </h2>
          <div className="space-y-3 divide-y divide-stone-200 dark:divide-white/10">
            {overview.moderationFlags.map((flag) => (
              <div key={flag.id} className="pt-3 first:pt-0 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-mono text-amber-700 dark:text-[#D4AF37]">
                    {flag.targetType} · Status: {flag.status}
                  </div>
                  <div className="text-sm font-semibold text-stone-900 dark:text-[#F4F1EA]">
                    {flag.targetTitle}
                  </div>
                  <div className="text-xs text-stone-600 dark:text-stone-400">
                    Reason: {flag.reason} (Reported by {flag.reporterName})
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onModerateFlag(flag.id, 'add_cw').then(loadOverview)}
                    className="px-3 py-1.5 text-xs font-semibold rounded border border-amber-400/50 text-amber-800 dark:text-[#D4AF37] cursor-pointer"
                  >
                    Add Content Warning
                  </button>
                  <button
                    type="button"
                    onClick={() => void onModerateFlag(flag.id, 'remove_post').then(loadOverview)}
                    className="px-3 py-1.5 text-xs font-semibold rounded bg-rose-700 text-white cursor-pointer"
                  >
                    Remove Post
                  </button>
                  <button
                    type="button"
                    onClick={() => void onModerateFlag(flag.id, 'dismiss').then(loadOverview)}
                    className="px-3 py-1.5 text-xs font-medium rounded border border-stone-300 dark:border-white/15 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2B: ENTERPRISE MEDIA PIPELINE & CONNECTORS */}
      {activeTab === 'media_pipeline' && <MediaPipelineAdminPanel />}

      {/* TAB 3: MATERIAL UPLOADS & POPIA / TERMS / FAQ EDITOR */}
      {activeTab === 'materials' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onPublishEvidence({
                trackingCode: evCode,
                title: evTitle,
                summary: evSummary,
                classification: evClass,
                category: evCat,
                province: evProv,
                sourceRef: evSourceRef,
                externalUrl: evUrl || undefined,
              });
              setEvTitle('');
              setEvSummary('');
              setEvSourceRef('');
              setEvUrl('');
              await loadOverview();
            }}
            className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3"
          >
            <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#D4AF37] flex items-center gap-2">
              <FilePlus2 className="w-4 h-4" />
              <span>Upload Public Evidence or Policy Material</span>
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                value={evCode}
                onChange={(e) => setEvCode(e.target.value)}
                placeholder="Case Ref (ANON-...)"
                className="px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
              />
              <select
                value={evClass}
                onChange={(e) => setEvClass(e.target.value as EvidenceRecord['classification'])}
                className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
              >
                <option value="Verified Official Finding">Verified Official Finding</option>
                <option value="Corroborated Document">Corroborated Document</option>
                <option value="Allegation — Unverified">Allegation — Unverified</option>
              </select>
              <select
                value={evCat}
                onChange={(e) => setEvCat(e.target.value as ReportCategory)}
                className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
              >
                {REPORT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={evProv}
                onChange={(e) => setEvProv(e.target.value as Province)}
                className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
              >
                {PROVINCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <input
              required
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder="Document or Finding Title"
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
            />
            <textarea
              required
              rows={3}
              value={evSummary}
              onChange={(e) => setEvSummary(e.target.value)}
              placeholder="Detailed findings summary..."
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
            />
            <input
              value={evSourceRef}
              onChange={(e) => setEvSourceRef(e.target.value)}
              placeholder="Official source reference (e.g., Gazette / Court Directive #)"
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
            />
            <input
              type="url"
              value={evUrl}
              onChange={(e) => setEvUrl(e.target.value)}
              placeholder="Optional public document URL (https://...)"
              className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
            >
              Publish &amp; SHA-256 Hash Material
            </button>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onUpdateGovernance({ popiaSummary, termsSummary, allegationNotice });
              setGovSavedMsg('POPIA Privacy Charter & Terms updated live.');
              setTimeout(() => setGovSavedMsg(null), 3000);
            }}
            className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3"
          >
            <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#10B981]">
              POPIA Act Policy, Allegation Notice &amp; Terms Editor
            </h2>
            <div>
              <label className="block text-xs font-medium mb-1">POPIA Act Privacy Charter</label>
              <textarea
                rows={3}
                value={popiaSummary}
                onChange={(e) => setPopiaSummary(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Platform Terms Summary</label>
              <textarea
                rows={3}
                value={termsSummary}
                onChange={(e) => setTermsSummary(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Allegation vs Verified Fact Banner</label>
              <textarea
                rows={2}
                value={allegationNotice}
                onChange={(e) => setAllegationNotice(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
              />
            </div>
            {govSavedMsg && (
              <p className="text-xs text-emerald-700 dark:text-[#10B981] font-medium">{govSavedMsg}</p>
            )}
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer"
            >
              Save POPIA &amp; Governance Terms
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: ORGANIZATION EMAIL ROLES */}
      {activeTab === 'roles' && (
        <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newRoleEmail.trim()) return;
              const nextRoles = await onApproveRole(newRoleEmail, newRoleType);
              setOverview((prev) => (prev ? { ...prev, orgRoles: nextRoles } : prev));
              setNewRoleEmail('');
            }}
            className="flex flex-col sm:flex-row gap-2.5 pb-4 border-b border-stone-200 dark:border-white/10"
          >
            <input
              type="email"
              required
              value={newRoleEmail}
              onChange={(e) => setNewRoleEmail(e.target.value)}
              placeholder="Approve organization Google email (e.g. analyst@org.za)"
              className="flex-1 px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
            />
            <select
              value={newRoleType}
              onChange={(e) => setNewRoleType(e.target.value as OrgStaffRole)}
              className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg"
            >
              <option value="Case Analyst">Case Analyst</option>
              <option value="Moderation Lead">Moderation Lead</option>
              <option value="Compliance Officer">Compliance Officer</option>
              <option value="Super Admin">Super Admin</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Approve Email</span>
            </button>
          </form>

          <div className="divide-y divide-stone-200 dark:divide-white/10">
            {overview.orgRoles.map((role) => (
              <div key={role.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-mono font-semibold text-stone-900 dark:text-[#F4F1EA]">
                    {role.email}
                  </div>
                  <div className="text-stone-500 dark:text-stone-400">
                    Role: {role.role} · Approved by {role.approvedBy}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const nextRoles = await onRevokeRole(role.email);
                    setOverview((prev) => (prev ? { ...prev, orgRoles: nextRoles } : prev));
                  }}
                  className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Revoke</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: WORKFLOW AUTOMATION, SIGN-IN ANALYTICS & AUDIT LOGS */}
      {activeTab === 'workflows' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
            <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#D4AF37] flex items-center gap-2">
              <Workflow className="w-4 h-4" />
              <span>Automated Intake &amp; Escalation Workflows</span>
            </h2>
            <div className="divide-y divide-stone-200 dark:divide-white/10">
              {overview.workflows.map((wf) => (
                <div key={wf.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-stone-900 dark:text-[#F4F1EA]">{wf.name}</div>
                    <div className="text-stone-500 dark:text-stone-400">
                      Trigger: {wf.trigger} · Executions: {wf.executionsCount}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onToggleWorkflow(wf.id, !wf.enabled).then(loadOverview)}
                    className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                      wf.enabled
                        ? 'bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D]'
                        : 'border border-stone-300 dark:border-white/15 text-stone-500'
                    }`}
                  >
                    {wf.enabled ? 'Active' : 'Paused'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
              <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#10B981]" />
                <span>Sign-In Activity Analytics ({overview.signInLogs.length})</span>
              </h2>
              <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                {overview.signInLogs.length === 0 ? (
                  <p className="text-stone-500">No sign-in records recorded yet.</p>
                ) : (
                  overview.signInLogs.map((log) => (
                    <div key={log.id} className="p-2.5 rounded border border-stone-200 dark:border-white/10 flex justify-between gap-2">
                      <div>
                        <div className="font-mono font-semibold">{log.email}</div>
                        <div className="text-stone-500">{log.displayName} · {log.isOrgAdmin ? 'Org Staff' : 'Citizen'}</div>
                      </div>
                      <span className="font-mono text-[11px] text-stone-500">
                        {new Date(log.timestamp).toLocaleTimeString('en-ZA')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
              <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
                <span>Immutable Audit Trail ({overview.auditLogs.length})</span>
              </h2>
              <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                {overview.auditLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded border border-stone-200 dark:border-white/10">
                    <div className="flex justify-between font-mono text-[11px] text-[#D4AF37]">
                      <span>{log.action}</span>
                      <span>{new Date(log.createdAt).toLocaleTimeString('en-ZA')}</span>
                    </div>
                    <div className="text-stone-700 dark:text-stone-300 mt-0.5">{log.detail}</div>
                    <div className="text-[11px] text-stone-500">Actor: {log.actorEmail}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
