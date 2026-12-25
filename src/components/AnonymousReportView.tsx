import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Lock,
  PhoneCall,
  Search,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import {
  PROVINCES,
  REPORT_CATEGORIES,
  type EncryptedPayload,
  type GovernanceConfig,
  type IncidentReport,
  type Province,
  type ReportCategory,
  type ReportUrgency,
} from '../types/civic';
import {
  computeZkCommitment,
  decryptZeroKnowledgePayload,
  encryptZeroKnowledgePayload,
  generateTrackingCode,
  generateZkPassphrase,
} from '../utils/crypto';
import { EMERGENCY_CONTACTS } from '../data/seedData';
import type { ScamIntakePrefillDraft } from './ScamShieldView';

interface AnonymousReportViewProps {
  initialLookupCode?: string | null;
  initialDraft?: ScamIntakePrefillDraft | null;
  governance: GovernanceConfig;
  onSubmitReport: (payload: {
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
  }) => Promise<IncidentReport>;
}

interface DecryptedSecretDetails {
  description: string;
  involvedEntity: string;
  evidenceNotes: string;
}

export function AnonymousReportView({
  initialLookupCode,
  initialDraft,
  governance,
  onSubmitReport,
}: AnonymousReportViewProps) {
  const [tab, setTab] = useState<'submit' | 'lookup'>(initialLookupCode ? 'lookup' : 'submit');

  const [category, setCategory] = useState<ReportCategory>('Gender-Based Violence (GBV)');
  const [urgency, setUrgency] = useState<ReportUrgency>('High Priority');
  const [province, setProvince] = useState<Province>('Gauteng');
  const [municipality, setMunicipality] = useState('');
  const [title, setTitle] = useState('');
  const [publicSummary, setPublicSummary] = useState('');
  const [description, setDescription] = useState('');
  const [involvedEntity, setInvolvedEntity] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [receipt, setReceipt] = useState<{
    report: IncidentReport;
    zkPassphrase: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [lookupCode, setLookupCode] = useState(initialLookupCode || '');
  const [lookupKey, setLookupKey] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [foundReport, setFoundReport] = useState<IncidentReport | null>(null);
  const [decryptedSecret, setDecryptedSecret] = useState<DecryptedSecretDetails | null>(null);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [followUpText, setFollowUpText] = useState('');
  const [decryptedNotes, setDecryptedNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (initialLookupCode) {
      setTab('lookup');
      setLookupCode(initialLookupCode);
      void performLookup(initialLookupCode);
    }
  }, [initialLookupCode]);

  useEffect(() => {
    if (initialDraft) {
      setTab('submit');
      setCategory(initialDraft.category);
      setUrgency(initialDraft.urgency);
      setProvince(initialDraft.province);
      setTitle(initialDraft.title);
      setPublicSummary(initialDraft.publicSummary);
      setDescription(initialDraft.description);
      setEvidenceNotes(initialDraft.evidenceNotes);
    }
  }, [initialDraft]);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // ignore clipboard restrictions
    }
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleDownloadKeyfile = (code: string, passphrase: string) => {
    const text = [
      'GBV & GCL Transparency and Accountability — Zero-Knowledge Recovery Receipt',
      '=========================================================================',
      `Tracking Code: ${code}`,
      `Zero-Knowledge Decryption Key: ${passphrase}`,
      '',
      'Store this file offline. The server never stores your decryption key.',
    ].join('\n');

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${code}_zk_key.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (title.trim().length < 4) {
      setFormError('Please provide an incident headline (minimum 4 characters).');
      return;
    }
    if (municipality.trim().length < 2) {
      setFormError('Please specify the municipality, district, or department.');
      return;
    }
    if (description.trim().length < 10) {
      setFormError('Please provide detailed incident information (minimum 10 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const trackingCode = generateTrackingCode();
      const zkPassphrase = generateZkPassphrase();
      const zkCommitment = await computeZkCommitment(trackingCode, zkPassphrase);

      const encryptedDetails = await encryptZeroKnowledgePayload(
        {
          description: description.trim(),
          involvedEntity: involvedEntity.trim(),
          evidenceNotes: evidenceNotes.trim(),
        },
        zkPassphrase
      );

      const created = await onSubmitReport({
        trackingCode,
        zkCommitment,
        isAnonymous: true,
        isZeroKnowledge: true,
        category,
        urgency,
        province,
        municipality: municipality.trim(),
        title: title.trim(),
        publicSummary:
          publicSummary.trim() ||
          `Zero-knowledge encrypted ${category} report filed for ${municipality.trim()}, ${province}.`,
        encryptedDetails,
      });

      setReceipt({ report: created, zkPassphrase });
      setTitle('');
      setMunicipality('');
      setPublicSummary('');
      setDescription('');
      setInvolvedEntity('');
      setEvidenceNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to encrypt and submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  const performLookup = async (codeOverride?: string) => {
    const code = (codeOverride ?? lookupCode).trim().toUpperCase();
    if (!code) return;

    setLookupLoading(true);
    setLookupError(null);
    setDecryptError(null);
    setDecryptedSecret(null);
    setDecryptedNotes({});

    try {
      const res = await fetch(`/api/anonymous-reports/${encodeURIComponent(code)}`);
      const data = (await res.json()) as { report?: IncidentReport; error?: string };
      if (!res.ok || !data.report) {
        throw new Error(data.error || 'No report found with that tracking code.');
      }
      setFoundReport(data.report);
    } catch (err) {
      setFoundReport(null);
      setLookupError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleDecryptRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!foundReport || !foundReport.encryptedDetails) return;
    setDecryptError(null);

    try {
      const commitment = await computeZkCommitment(foundReport.trackingCode, lookupKey);
      if (commitment !== foundReport.zkCommitment) {
        throw new Error('Zero-knowledge key does not match this tracking code commitment.');
      }
      const secret = await decryptZeroKnowledgePayload<DecryptedSecretDetails>(
        foundReport.encryptedDetails,
        lookupKey
      );
      setDecryptedSecret(secret);

      const noteResults: Record<string, string> = {};
      for (const note of foundReport.followUpNotes) {
        if (note.encryptedNote) {
          try {
            const decoded = await decryptZeroKnowledgePayload<{ text: string }>(
              note.encryptedNote,
              lookupKey
            );
            noteResults[note.id] = decoded.text;
          } catch {
            noteResults[note.id] = '[Unable to decrypt note]';
          }
        }
      }
      setDecryptedNotes(noteResults);
    } catch (err) {
      setDecryptedSecret(null);
      setDecryptError(
        err instanceof Error ? err.message : 'Decryption failed. Verify your Zero-Knowledge Key.'
      );
    }
  };

  const handleAppendEncryptedFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!foundReport || !followUpText.trim() || !lookupKey.trim()) return;
    setDecryptError(null);

    try {
      const zkCommitment = await computeZkCommitment(foundReport.trackingCode, lookupKey);
      const encryptedNote = await encryptZeroKnowledgePayload({ text: followUpText.trim() }, lookupKey);

      const res = await fetch(
        `/api/anonymous-reports/${encodeURIComponent(foundReport.trackingCode)}/followup`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ zkCommitment, encryptedNote }),
        }
      );
      const data = (await res.json()) as { report?: IncidentReport; error?: string };
      if (!res.ok || !data.report) {
        throw new Error(data.error || 'Could not append encrypted update.');
      }
      setFoundReport(data.report);
      const latest = data.report.followUpNotes[data.report.followUpNotes.length - 1];
      if (latest) {
        setDecryptedNotes((prev) => ({ ...prev, [latest.id]: followUpText.trim() }));
      }
      setFollowUpText('');
    } catch (err) {
      setDecryptError(err instanceof Error ? err.message : 'Unable to send follow-up.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/30 bg-white dark:bg-[#12141A] p-6 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-[#10B981] mb-1">
            Client-Side AES-256-GCM Encryption · Zero-Knowledge Tracking · POPIA Compliant
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA]">
            Anonymous Whistleblower &amp; GBV Reporting
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
            Your narrative, involved entities, and evidence notes are encrypted inside your browser before transmission. Every submission triggers an instant secure alert to verified Organization Admins.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('submit')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'submit'
                ? 'bg-white dark:bg-[#181B23] text-stone-950 dark:text-[#D4AF37]'
                : 'text-stone-600 dark:text-stone-400'
            }`}
          >
            File Anonymous Report
          </button>
          <button
            type="button"
            onClick={() => setTab('lookup')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'lookup'
                ? 'bg-white dark:bg-[#181B23] text-stone-950 dark:text-[#D4AF37]'
                : 'text-stone-600 dark:text-stone-400'
            }`}
          >
            Zero-Knowledge Lookup
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          {tab === 'submit' ? (
            <>
              {receipt && (
                <section
                  aria-label="Zero-knowledge submission receipt"
                  data-testid="zk-receipt-card"
                  className="bg-emerald-50/70 dark:bg-[#10B981]/10 border border-emerald-300 dark:border-[#10B981]/40 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 text-emerald-800 dark:text-[#10B981]">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <h2 className="text-base font-display font-bold">
                      Encrypted Report Logged — Save Your Zero-Knowledge Credentials
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-emerald-900 dark:text-stone-200 leading-relaxed">
                    Your sensitive details were encrypted locally using AES-256-GCM. Only you hold the recovery key below.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="bg-white dark:bg-[#090A0D] border border-emerald-200 dark:border-[#10B981]/30 rounded-lg p-3.5">
                      <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        Public Tracking Code
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <span className="text-sm font-mono font-bold text-stone-950 dark:text-[#D4AF37]" data-testid="generated-tracking-code">
                          {receipt.report.trackingCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyValue('code', receipt.report.trackingCode)}
                          aria-label="Copy tracking code"
                          className="p-1.5 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/10 rounded cursor-pointer"
                        >
                          {copiedField === 'code' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="bg-white dark:bg-[#090A0D] border border-emerald-200 dark:border-[#10B981]/30 rounded-lg p-3.5">
                      <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        Zero-Knowledge Decryption Key
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <span className="text-xs font-mono font-bold text-stone-950 dark:text-[#F4F1EA] truncate" data-testid="generated-zk-key">
                          {receipt.zkPassphrase}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyValue('key', receipt.zkPassphrase)}
                          aria-label="Copy zero-knowledge key"
                          className="p-1.5 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/10 rounded shrink-0 cursor-pointer"
                        >
                          {copiedField === 'key' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadKeyfile(receipt.report.trackingCode, receipt.zkPassphrase)
                      }
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-[#D4AF37] text-[#090A0D] rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Offline Keyfile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLookupCode(receipt.report.trackingCode);
                        setLookupKey(receipt.zkPassphrase);
                        setTab('lookup');
                        void performLookup(receipt.report.trackingCode);
                      }}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-emerald-900 dark:text-[#10B981] border border-emerald-500/40 rounded-lg cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Verify &amp; Decrypt Case</span>
                    </button>
                  </div>
                </section>
              )}

              <form
                onSubmit={handleSubmit}
                className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-[#D4AF37]/25 rounded-xl p-6 space-y-5"
              >
                <div className="flex items-center justify-between gap-4 pb-3 border-b border-stone-200 dark:border-white/10">
                  <div className="flex items-center gap-2 text-stone-900 dark:text-[#F4F1EA]">
                    <Lock className="w-4 h-4 text-[#D4AF37]" />
                    <h2 className="text-base font-display font-bold">Zero-Knowledge Incident Form</h2>
                  </div>
                  <span className="text-xs font-mono text-stone-500 dark:text-stone-400">
                    PBKDF2 + AES-GCM-256
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="report-category" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Incident Category
                    </label>
                    <select
                      id="report-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as ReportCategory)}
                      className="w-full px-3 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                    >
                      {REPORT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="report-urgency" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Urgency Level
                    </label>
                    <select
                      id="report-urgency"
                      value={urgency}
                      onChange={(e) => setUrgency(e.target.value as ReportUrgency)}
                      className="w-full px-3 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                    >
                      <option value="Standard">Standard</option>
                      <option value="High Priority">High Priority</option>
                      <option value="Immediate Safety Risk">Immediate Safety Risk</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="report-province" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Province
                    </label>
                    <select
                      id="report-province"
                      value={province}
                      onChange={(e) => setProvince(e.target.value as Province)}
                      className="w-full px-3 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                    >
                      {PROVINCES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="report-municipality" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Municipality / District / Department
                    </label>
                    <input
                      id="report-municipality"
                      type="text"
                      value={municipality}
                      onChange={(e) => setMunicipality(e.target.value)}
                      placeholder="e.g., eThekwini Metro / Home Affairs"
                      maxLength={100}
                      className="w-full px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="report-title" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Non-Identifying Case Headline (Public Ledger)
                  </label>
                  <input
                    id="report-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Municipal water tender invoice discrepancy in Ward 9"
                    maxLength={160}
                    className="w-full px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                  />
                </div>

                <div>
                  <label htmlFor="report-public-summary" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Optional Redacted Summary (Visible in Public Accountability Ledger)
                  </label>
                  <input
                    id="report-public-summary"
                    type="text"
                    value={publicSummary}
                    onChange={(e) => setPublicSummary(e.target.value)}
                    placeholder="Leave blank to auto-generate a safe non-identifying summary"
                    maxLength={280}
                    className="w-full px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                  />
                </div>

                <div className="pt-4 border-t border-stone-200 dark:border-white/10 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-[#10B981]" />
                    <span>End-to-End Encrypted Fields (Never Stored in Plaintext)</span>
                  </div>

                  <div>
                    <label htmlFor="report-description" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Detailed Incident Narrative (Encrypted in Browser)
                    </label>
                    <textarea
                      id="report-description"
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Describe dates, locations, official actions, or safety barriers. Encrypted before leaving your device."
                      maxLength={2500}
                      className="w-full px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="report-entity" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                        Involved Office / Official / Station (Encrypted)
                      </label>
                      <input
                        id="report-entity"
                        type="text"
                        value={involvedEntity}
                        onChange={(e) => setInvolvedEntity(e.target.value)}
                        placeholder="Optional office or badge reference"
                        className="w-full px-3 py-2 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                      />
                    </div>
                    <div>
                      <label htmlFor="report-evidence" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                        Evidence Reference / Witness Notes (Encrypted)
                      </label>
                      <input
                        id="report-evidence"
                        type="text"
                        value={evidenceNotes}
                        onChange={(e) => setEvidenceNotes(e.target.value)}
                        placeholder="Voucher #, OB #, or archive hash"
                        className="w-full px-3 py-2 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                      />
                    </div>
                  </div>
                </div>

                {formError && (
                  <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#090A0D] bg-gradient-to-r from-[#D4AF37] to-[#B68E23] hover:brightness-105 rounded-lg disabled:opacity-50 transition-all cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>{submitting ? 'Encrypting & Submitting...' : 'Encrypt & Submit Anonymously'}</span>
                  </button>
                </div>
              </form>
            </>
          ) : (
            <section className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-6 space-y-6">
              <div>
                <h2 className="text-base font-display font-bold text-stone-950 dark:text-[#F4F1EA]">
                  Zero-Knowledge Case Tracker &amp; Local Decryption
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                  Enter any public tracking code (e.g., <span className="font-mono">ANON-4M9K2X</span>) to inspect its live pipeline stage, or enter your private Zero-Knowledge Key to decrypt protected evidence locally.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void performLookup();
                }}
                className="flex flex-col sm:flex-row gap-3"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label="Tracking code"
                    value={lookupCode}
                    onChange={(e) => setLookupCode(e.target.value)}
                    placeholder="Enter Tracking Code (ANON-XXXXXX)"
                    className="w-full pl-10 pr-4 py-2.5 text-sm font-mono uppercase bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="px-5 py-2.5 text-sm font-semibold bg-[#D4AF37] text-[#090A0D] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  {lookupLoading ? 'Checking...' : 'Check Status'}
                </button>
              </form>

              {lookupError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {lookupError}
                </p>
              )}

              {foundReport && (
                <div className="pt-4 border-t border-stone-200 dark:border-white/10 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono text-stone-500 dark:text-stone-400">
                        <span className="text-amber-800 dark:text-[#D4AF37] font-semibold">
                          {foundReport.trackingCode}
                        </span>{' '}
                        · {foundReport.province} · {foundReport.municipality}
                      </p>
                      <h3 className="text-lg font-display font-bold text-stone-950 dark:text-[#F4F1EA] mt-1">
                        {foundReport.title}
                      </h3>
                      <p className="text-sm text-stone-600 dark:text-stone-300 mt-1">
                        {foundReport.publicSummary}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-semibold text-emerald-700 dark:text-[#10B981]">
                        {foundReport.status} ({foundReport.pipelineStage})
                      </span>
                      <p className="text-[11px] font-mono text-stone-500 dark:text-stone-400 mt-0.5">
                        {foundReport.factTier}
                      </p>
                    </div>
                  </div>

                  {foundReport.encryptedDetails ? (
                    <div className="p-4 bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 rounded-xl space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">
                          {decryptedSecret ? (
                            <Unlock className="w-4 h-4 text-emerald-500" />
                          ) : (
                            <Lock className="w-4 h-4 text-[#D4AF37]" />
                          )}
                          <span>
                            {decryptedSecret
                              ? 'Private Narrative Decrypted Locally'
                              : 'Zero-Knowledge Encrypted Vault'}
                          </span>
                        </span>
                        <span className="text-[11px] font-mono text-stone-500 truncate max-w-[180px]">
                          SHA-256: {foundReport.zkCommitment.slice(0, 12)}...
                        </span>
                      </div>

                      {!decryptedSecret ? (
                        <form onSubmit={handleDecryptRecord} className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="text"
                            aria-label="Zero-Knowledge Decryption Key"
                            value={lookupKey}
                            onChange={(e) => setLookupKey(e.target.value)}
                            placeholder="Paste ZK-XXXX-XXXX-XXXX-XXXX key"
                            className="flex-1 px-3 py-2 text-xs font-mono bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 text-xs font-semibold bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] rounded-lg whitespace-nowrap cursor-pointer"
                          >
                            Verify &amp; Decrypt
                          </button>
                        </form>
                      ) : (
                        <div className="space-y-3" data-testid="decrypted-secret-panel">
                          <div className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-lg p-3.5 space-y-2">
                            <p className="text-xs font-semibold text-[#D4AF37]">Encrypted Narrative</p>
                            <p className="text-sm text-stone-900 dark:text-[#F4F1EA] leading-relaxed">
                              {decryptedSecret.description}
                            </p>
                            {decryptedSecret.involvedEntity && (
                              <p className="text-xs text-stone-600 dark:text-stone-400">
                                <span className="font-semibold">Involved Office/Entity:</span>{' '}
                                {decryptedSecret.involvedEntity}
                              </p>
                            )}
                            {decryptedSecret.evidenceNotes && (
                              <p className="text-xs text-stone-600 dark:text-stone-400">
                                <span className="font-semibold">Evidence Notes:</span>{' '}
                                {decryptedSecret.evidenceNotes}
                              </p>
                            )}
                          </div>

                          {foundReport.followUpNotes.length > 0 && (
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                                Encrypted Follow-Up Log
                              </p>
                              {foundReport.followUpNotes.map((note) => (
                                <div
                                  key={note.id}
                                  className="p-2.5 bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded text-xs text-stone-800 dark:text-stone-200"
                                >
                                  <span className="font-mono text-[11px] text-[#D4AF37] mr-2">
                                    [{note.statusAtNote}]
                                  </span>
                                  <span>{decryptedNotes[note.id] || 'Encrypted note'}</span>
                                </div>
                              ))}
                            </div>
                          )}

                          <form onSubmit={handleAppendEncryptedFollowUp} className="flex gap-2">
                            <input
                              type="text"
                              aria-label="Append encrypted follow-up note"
                              value={followUpText}
                              onChange={(e) => setFollowUpText(e.target.value)}
                              placeholder="Add an encrypted follow-up update..."
                              className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                            />
                            <button
                              type="submit"
                              className="px-3.5 py-2 text-xs font-semibold bg-[#D4AF37] text-[#090A0D] rounded-lg whitespace-nowrap cursor-pointer"
                            >
                              Encrypt &amp; Append
                            </button>
                          </form>
                        </div>
                      )}

                      {decryptError && (
                        <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                          {decryptError}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      This archived civic case uses a public oversight summary without a private encrypted vault.
                    </p>
                  )}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Protection Guarantees & Emergency Support */}
        <aside className="lg:col-span-4 space-y-5">
          <section className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-[#D4AF37]/25 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-display font-bold text-stone-950 dark:text-[#D4AF37]">
              POPIA Privacy &amp; Zero-Knowledge Guarantees
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              {governance.popiaSummary}
            </p>
            <ol className="space-y-2 text-xs text-stone-600 dark:text-stone-300 leading-relaxed border-t border-stone-200 dark:border-white/10 pt-3">
              <li>
                <span className="font-semibold text-stone-900 dark:text-[#F4F1EA]">01. Browser-Only Key:</span>{' '}
                256-bit recovery key never leaves your browser.
              </li>
              <li>
                <span className="font-semibold text-stone-900 dark:text-[#F4F1EA]">02. AES-256-GCM Ciphertext:</span>{' '}
                Evidence encrypted locally before network transmission.
              </li>
              <li>
                <span className="font-semibold text-stone-900 dark:text-[#F4F1EA]">03. SHA-256 Commitment:</span>{' '}
                Follow up or decrypt updates anonymously anytime.
              </li>
            </ol>
          </section>

          <section className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-stone-900 dark:text-[#F4F1EA]">
              <PhoneCall className="w-4 h-4 text-emerald-600 dark:text-[#10B981] shrink-0" />
              <h2 className="text-sm font-display font-bold">Immediate Crisis &amp; Reporting Lines</h2>
            </div>
            <ul className="divide-y divide-stone-200 dark:divide-white/10">
              {EMERGENCY_CONTACTS.map((c) => (
                <li key={c.name} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">{c.name}</span>
                    <span className="text-xs font-mono font-bold text-amber-700 dark:text-[#D4AF37] tabular-nums">
                      {c.number}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">{c.detail}</p>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
