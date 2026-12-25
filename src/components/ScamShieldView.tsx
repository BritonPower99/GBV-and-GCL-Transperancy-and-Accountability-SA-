import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  EyeOff,
  Lock,
  Plus,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  evaluateOnDeviceConversationRisk,
  parseRawTranscriptToTurns,
  SCAM_SCENARIO_PRESETS,
  type ConversationTurnInput,
} from '../utils/scamShieldLocal';
import type { Province, ReportCategory, ReportUrgency } from '../types/civic';

export interface ScamIntakePrefillDraft {
  category: ReportCategory;
  urgency: ReportUrgency;
  province: Province;
  title: string;
  publicSummary: string;
  description: string;
  evidenceNotes: string;
}

interface Stage2DeepAnalysisPayload {
  manipulationAssessment:
    | 'Confirmed Social Engineering'
    | 'Deceptive Coercion'
    | 'Uncertain — Exercise Caution'
    | 'Benign Civic Dialogue';
  confidenceScore: number;
  tacticalPlaybook: string;
  psychologicalTriggers: Array<{
    trigger: string;
    turnReference: string;
    explanation: string;
  }>;
  protectiveActions: string[];
  recommendedIntakeCategory: ReportCategory;
  analyzedAt: string;
  retentionMode: 'zero_server_retention';
}

interface ScamShieldViewProps {
  onEscalateToZeroKnowledgeIntake: (draft: ScamIntakePrefillDraft) => void;
}

export function ScamShieldView({ onEscalateToZeroKnowledgeIntake }: ScamShieldViewProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(SCAM_SCENARIO_PRESETS[0].id);
  const [channelContext, setChannelContext] = useState<string>(SCAM_SCENARIO_PRESETS[0].channel);
  const [inputMode, setInputMode] = useState<'turns' | 'paste'>('turns');
  const [turns, setTurns] = useState<ConversationTurnInput[]>(SCAM_SCENARIO_PRESETS[0].turns);
  const [rawPasteText, setRawPasteText] = useState<string>(
    SCAM_SCENARIO_PRESETS[0].turns.map((t) => `[${t.timestamp || '09:00'}] ${t.sender}: ${t.text}`).join('\n')
  );

  const [newTurnSender, setNewTurnSender] = useState<'Contact' | 'You'>('Contact');
  const [newTurnText, setNewTurnText] = useState('');
  const [showRedactedPreview, setShowRedactedPreview] = useState(false);

  const [stage2Loading, setStage2Loading] = useState(false);
  const [stage2Error, setStage2Error] = useState<string | null>(null);
  const [stage2Result, setStage2Result] = useState<Stage2DeepAnalysisPayload | null>(null);

  const activeTurns = useMemo(() => {
    return inputMode === 'paste' ? parseRawTranscriptToTurns(rawPasteText) : turns;
  }, [inputMode, rawPasteText, turns]);

  // Stage 1 runs 100% deterministically in the browser with zero cloud egress
  const stage1 = useMemo(() => evaluateOnDeviceConversationRisk(activeTurns), [activeTurns]);

  const handleLoadPreset = (presetId: string) => {
    const preset = SCAM_SCENARIO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setChannelContext(preset.channel);
    setTurns(preset.turns);
    setRawPasteText(
      preset.turns.map((t) => `[${t.timestamp || '09:00'}] ${t.sender}: ${t.text}`).join('\n')
    );
    setStage2Result(null);
    setStage2Error(null);
  };

  const handleAddTurn = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTurnText.trim();
    if (!clean) return;
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const nextTurns: ConversationTurnInput[] = [
      ...activeTurns,
      {
        id: `turn-${Date.now()}`,
        sender: newTurnSender === 'You' ? 'You' : 'Unknown Contact',
        timestamp: hhmm,
        text: clean,
      },
    ];
    setTurns(nextTurns);
    setRawPasteText(nextTurns.map((t) => `[${t.timestamp || hhmm}] ${t.sender}: ${t.text}`).join('\n'));
    setNewTurnText('');
    setStage2Result(null);
    setStage2Error(null);
  };

  const handleRemoveTurn = (turnId: string) => {
    const nextTurns = activeTurns.filter((t) => t.id !== turnId);
    setTurns(nextTurns);
    setRawPasteText(
      nextTurns.map((t) => `[${t.timestamp || '09:00'}] ${t.sender}: ${t.text}`).join('\n')
    );
    setStage2Result(null);
    setStage2Error(null);
  };

  const handleRunStage2DeepAudit = async () => {
    if (!stage1.scrubbedTranscript || stage1.scrubbedTranscript.trim().length < 10) {
      setStage2Error('Add at least 10 characters of conversation text before running Stage 2 analysis.');
      return;
    }
    setStage2Loading(true);
    setStage2Error(null);
    try {
      const res = await fetch('/api/scam-shield/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scrubbedTranscript: stage1.scrubbedTranscript,
          channelContext,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        analysis?: Stage2DeepAnalysisPayload;
        error?: string;
      };
      if (!res.ok || !data.analysis) {
        throw new Error(data.error || 'Unable to complete Stage 2 deep context analysis.');
      }
      setStage2Result(data.analysis);
    } catch (err) {
      setStage2Error(err instanceof Error ? err.message : 'Unable to reach Stage 2 analysis endpoint.');
    } finally {
      setStage2Loading(false);
    }
  };

  const handleReportInZeroKnowledge = () => {
    const matchedSummary =
      stage1.axesTriggered.length > 0
        ? stage1.axesTriggered.join(', ')
        : 'Suspicious conversational solicitation';
    onEscalateToZeroKnowledgeIntake({
      category: stage2Result?.recommendedIntakeCategory || stage1.recommendedCategory,
      urgency: stage1.recommendedUrgency,
      province: 'National',
      title: `Conversational ${stage1.recommendedCategory === 'Gender-Based Violence (GBV)' ? 'GBV Coercion / Relief Scam' : 'Impersonation & Solicitation'} (${channelContext})`,
      publicSummary: `Two-Stage Scam Shield flagged ${matchedSummary} across ${activeTurns.length} message turns. Redacted report escalated to encrypted intake.`,
      description: [
        `Channel: ${channelContext}`,
        `Stage 1 On-Device Severity: ${stage1.severity} (${stage1.riskScore}/100)`,
        `Detected Tactics: ${matchedSummary}`,
        stage2Result ? `Stage 2 Assessment: ${stage2Result.manipulationAssessment} — ${stage2Result.tacticalPlaybook}` : '',
        '',
        'PII-Scrubbed Conversation Log:',
        stage1.scrubbedTranscript,
      ]
        .filter(Boolean)
        .join('\n'),
      evidenceNotes: `Redacted PII counts: ${stage1.redactionCounts.saIdNumbers} SA IDs, ${stage1.redactionCounts.phoneNumbers} phones, ${stage1.redactionCounts.financialRefs} financial tokens`,
    });
  };

  const severityTone =
    stage1.severity === 'High Risk'
      ? 'text-rose-700 dark:text-rose-400'
      : stage1.severity === 'Suspicious'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-emerald-700 dark:text-[#10B981]';

  const totalPiiRedacted =
    stage1.redactionCounts.saIdNumbers +
    stage1.redactionCounts.phoneNumbers +
    stage1.redactionCounts.emails +
    stage1.redactionCounts.financialRefs;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-6 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
        <div className="max-w-3xl space-y-2">
          <p className="text-xs font-medium text-emerald-700 dark:text-[#10B981]">
            Two-Stage On-Device Conversational Defense · Zero Cloud Egress on Benign Chats · PII-Scrubbed Stage 2 Audit
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-stone-950 dark:text-[#F4F1EA]">
            Conversation-Based Scam &amp; Coercion Shield
          </h1>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
            Built on the GovTech Singapore &amp; Google privacy-first two-stage architecture: a lightweight on-device classifier screens multi-turn messaging locally in your browser first, escalating to deep contextual reasoning only when impersonation, urgency, or financial coercion patterns emerge.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-stone-600 dark:text-stone-300 border-t lg:border-t-0 pt-3 lg:pt-0 border-stone-200 dark:border-white/10 shrink-0">
          <div className="space-y-0.5">
            <div className="text-[11px] text-stone-500 dark:text-stone-400">Cloud Egress (Stage 1)</div>
            <div className="font-mono font-semibold text-emerald-700 dark:text-[#10B981] tabular-nums" data-testid="stage1-bytes-sent">
              {stage1.networkBytesTransmitted} Bytes
            </div>
          </div>
          <div className="h-7 w-px bg-stone-200 dark:bg-white/10" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="text-[11px] text-stone-500 dark:text-stone-400">Local Screening Latency</div>
            <div className="font-mono font-semibold text-stone-900 dark:text-[#F4F1EA] tabular-nums">
              {stage1.analyzedLocallyMs} ms
            </div>
          </div>
        </div>
      </div>

      {/* Scenario Presets & Mode Switch */}
      <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Test scenario presets">
          {SCAM_SCENARIO_PRESETS.map((preset) => {
            const active = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleLoadPreset(preset.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-amber-50 dark:bg-[#D4AF37]/15 text-amber-900 dark:text-[#E5C158] border border-amber-300/70 dark:border-[#D4AF37]/40'
                    : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.05] border border-stone-200 dark:border-white/10'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 rounded-lg self-start shrink-0">
          <button
            type="button"
            onClick={() => setInputMode('turns')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
              inputMode === 'turns'
                ? 'bg-white dark:bg-[#181B23] text-stone-950 dark:text-[#D4AF37]'
                : 'text-stone-600 dark:text-stone-400'
            }`}
          >
            Turn Builder
          </button>
          <button
            type="button"
            onClick={() => setInputMode('paste')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
              inputMode === 'paste'
                ? 'bg-white dark:bg-[#181B23] text-stone-950 dark:text-[#D4AF37]'
                : 'text-stone-600 dark:text-stone-400'
            }`}
          >
            Paste Transcript
          </button>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Multi-Turn Conversation & On-Device Highlighting */}
        <section className="lg:col-span-7 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200 dark:border-white/10">
            <div>
              <h2 className="text-base font-display font-bold text-stone-950 dark:text-[#F4F1EA]">
                Multi-Turn Conversation Thread
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                {channelContext} · {activeTurns.length} messages analyzed locally
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowRedactedPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-white/15 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-white/[0.05] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5 text-emerald-600 dark:text-[#10B981]" />
              <span>{showRedactedPreview ? 'Show Original Thread' : `Preview PII Redacted (${totalPiiRedacted})`}</span>
            </button>
          </div>

          {showRedactedPreview ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-stone-600 dark:text-stone-300">
                <span>SA IDs masked: <strong className="font-mono tabular-nums">{stage1.redactionCounts.saIdNumbers}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Phones masked: <strong className="font-mono tabular-nums">{stage1.redactionCounts.phoneNumbers}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Emails masked: <strong className="font-mono tabular-nums">{stage1.redactionCounts.emails}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Financial tokens masked: <strong className="font-mono tabular-nums">{stage1.redactionCounts.financialRefs}</strong></span>
              </div>
              <pre
                data-testid="pii-redacted-preview"
                className="p-4 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 text-xs font-mono text-stone-800 dark:text-stone-200 whitespace-pre-wrap leading-relaxed"
              >
                {stage1.scrubbedTranscript || 'No conversation lines to inspect.'}
              </pre>
            </div>
          ) : inputMode === 'paste' ? (
            <div className="space-y-2">
              <label htmlFor="scam-raw-paste" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                Paste WhatsApp, Telegram, or SMS messages (one turn per line)
              </label>
              <textarea
                id="scam-raw-paste"
                rows={10}
                value={rawPasteText}
                onChange={(e) => {
                  setRawPasteText(e.target.value);
                  setStage2Result(null);
                }}
                placeholder="[09:12] Unknown: Hello this is SAPS Fraud Desk..."
                className="w-full p-3.5 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 text-xs sm:text-sm text-stone-900 dark:text-[#F4F1EA] font-mono leading-relaxed"
              />
            </div>
          ) : (
            <div className="space-y-3" data-testid="scam-turn-list">
              {activeTurns.length === 0 ? (
                <div className="p-6 text-center rounded-lg border border-dashed border-stone-300 dark:border-white/15 text-xs text-stone-500 dark:text-stone-400">
                  No conversation turns added yet. Load a preset scenario above or add a message turn below.
                </div>
              ) : (
                activeTurns.map((turn, idx) => {
                  const flag = stage1.turnFlags.find((f) => f.turnId === turn.id);
                  const isSelf = turn.sender === 'You';
                  return (
                    <div
                      key={turn.id}
                      className={`p-3.5 rounded-lg border space-y-2 ${
                        flag
                          ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-300/70 dark:border-rose-500/35'
                          : isSelf
                            ? 'bg-stone-50 dark:bg-[#090A0D] border-stone-200 dark:border-white/10'
                            : 'bg-white dark:bg-[#151821] border-stone-200 dark:border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 text-stone-700 dark:text-stone-300 min-w-0">
                          <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                            #{idx + 1}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-stone-950 dark:text-[#F4F1EA] truncate">
                            {turn.sender}
                          </span>
                          {turn.timestamp && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[11px] text-stone-500 tabular-nums">
                                {turn.timestamp}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {flag && (
                            <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 font-mono tabular-nums">
                              +{flag.turnScore} risk
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveTurn(turn.id)}
                            aria-label={`Remove turn ${idx + 1}`}
                            className="p-1 text-stone-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-stone-800 dark:text-stone-200 leading-relaxed">
                        {turn.text}
                      </p>

                      {flag && (
                        <div className="pt-1.5 border-t border-rose-200/70 dark:border-rose-500/20 text-[11px] text-rose-800 dark:text-rose-300">
                          Flagged locally: {flag.matchedPhrases.join(' · ')}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Add Message Turn Form */}
          <form onSubmit={handleAddTurn} className="pt-4 border-t border-stone-200 dark:border-white/10 space-y-2.5">
            <label htmlFor="add-turn-input" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
              Simulate or Append Next Conversation Message (Screened Locally in Browser)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                aria-label="Message speaker"
                value={newTurnSender}
                onChange={(e) => setNewTurnSender(e.target.value as 'Contact' | 'You')}
                className="sm:w-32 px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
              >
                <option value="Contact">Contact</option>
                <option value="You">You</option>
              </select>
              <input
                id="add-turn-input"
                type="text"
                value={newTurnText}
                onChange={(e) => setNewTurnText(e.target.value)}
                placeholder="Type next message to test multi-turn escalation..."
                maxLength={600}
                className="flex-1 px-3 py-2 text-xs sm:text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-stone-900 dark:bg-[#D4AF37] text-white dark:text-[#090A0D] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Turn</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right Column: Two-Stage Verdict & Actions */}
        <aside className="lg:col-span-5 space-y-5">
          {/* Stage 1 Verdict Card */}
          <section
            aria-label="Stage 1 on-device classification"
            className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-200 dark:border-white/10">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#D4AF37] shrink-0" />
                <div>
                  <h2 className="text-sm font-display font-bold text-stone-950 dark:text-[#F4F1EA]">
                    Stage 1 · On-Device Classifier
                  </h2>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Runs inside your browser · No server transmission
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className={`text-sm font-bold ${severityTone}`} data-testid="stage1-severity">
                  {stage1.severity}
                </div>
                <div className="text-xs font-mono text-stone-500 dark:text-stone-400 tabular-nums" data-testid="stage1-score">
                  {stage1.riskScore}/100
                </div>
              </div>
            </div>

            <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
              {stage1.escalationReason}
            </p>

            {/* Gate Status */}
            <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500 dark:text-stone-400">Two-Stage Gate</span>
                <span
                  data-testid="stage1-gate-status"
                  className={`font-semibold ${
                    stage1.shouldEscalateToStage2
                      ? 'text-amber-700 dark:text-[#D4AF37]'
                      : 'text-emerald-700 dark:text-[#10B981]'
                  }`}
                >
                  {stage1.shouldEscalateToStage2
                    ? 'Escalation Triggered'
                    : 'Cleared Locally (Skip Cloud)'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500 dark:text-stone-400">Multi-Turn Progression</span>
                <span className="font-mono font-semibold text-stone-900 dark:text-[#F4F1EA]">
                  {stage1.multiTurnEscalationDetected ? 'Detected' : 'Not Detected'}
                </span>
              </div>
            </div>

            {stage1.axesTriggered.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  Behavioral Tactic Axes Matched
                </div>
                <ul className="space-y-1 text-xs text-stone-800 dark:text-stone-200">
                  {stage1.axesTriggered.map((axis) => (
                    <li key={axis} className="flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-[#D4AF37] shrink-0" />
                      <span>{axis}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Stage 2 Trigger */}
            <div className="pt-2 border-t border-stone-200 dark:border-white/10 space-y-2.5">
              <button
                type="button"
                disabled={stage2Loading}
                onClick={handleRunStage2DeepAudit}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-600 dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#090A0D] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Shield className="w-4 h-4" />
                <span>
                  {stage2Loading
                    ? 'Running Stage 2 Context Analysis...'
                    : 'Run PII-Scrubbed Stage 2 Context Analysis'}
                </span>
              </button>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                Opt-in only: SA IDs, personal phone numbers, emails, and financial codes are scrubbed locally before Stage 2 evaluation (zero server retention).
              </p>
            </div>
          </section>

          {/* Stage 2 Deep Context Result */}
          {stage2Error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs text-rose-800 dark:text-rose-200"
            >
              {stage2Error}
            </div>
          )}

          {stage2Result && (
            <section
              aria-label="Stage 2 deep context analysis"
              data-testid="stage2-result-panel"
              className="rounded-xl border border-emerald-300/70 dark:border-[#10B981]/35 bg-white dark:bg-[#12141A] p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-stone-200 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-[#10B981] shrink-0" />
                  <div>
                    <h3 className="text-sm font-display font-bold text-stone-950 dark:text-[#F4F1EA]">
                      Stage 2 · Deep Context Audit
                    </h3>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      Zero server retention · PII scrubbed
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-emerald-700 dark:text-[#10B981]">
                    {stage2Result.manipulationAssessment}
                  </div>
                  <div className="text-[11px] font-mono text-stone-500 tabular-nums">
                    {stage2Result.confidenceScore}% confidence
                  </div>
                </div>
              </div>

              <p className="text-xs text-stone-700 dark:text-stone-200 leading-relaxed">
                {stage2Result.tacticalPlaybook}
              </p>

              {stage2Result.psychologicalTriggers.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                    Manipulative Intent Breakdown
                  </div>
                  <div className="space-y-2">
                    {stage2Result.psychologicalTriggers.map((trig, i) => (
                      <div
                        key={`${trig.trigger}-${i}`}
                        className="p-2.5 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 text-xs space-y-0.5"
                      >
                        <div className="font-semibold text-stone-900 dark:text-[#E5C158]">
                          {trig.trigger} · <span className="font-mono font-normal text-stone-500">{trig.turnReference}</span>
                        </div>
                        <p className="text-stone-600 dark:text-stone-300 leading-relaxed">{trig.explanation}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {stage2Result.protectiveActions.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                    Recommended Protective Actions (South Africa)
                  </div>
                  <ul className="space-y-1.5 text-xs text-stone-700 dark:text-stone-200">
                    {stage2Result.protectiveActions.map((act, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#10B981] shrink-0 mt-0.5" />
                        <span>{act}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* Direct Handoff to Zero-Knowledge Encrypted Reporting */}
          <section className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
            <div className="flex items-center gap-2 text-stone-950 dark:text-[#F4F1EA]">
              <Lock className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="text-sm font-display font-bold">Preserve Evidence Without Identity Exposure</h3>
            </div>
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              Targeted by fake police/official extortion, shelter relief fraud, or procurement bribery? File the PII-scrubbed evidence directly into our AES-256-GCM Zero-Knowledge Intake Vault.
            </p>
            <button
              type="button"
              onClick={handleReportInZeroKnowledge}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#D4AF37] hover:brightness-105 text-[#090A0D] whitespace-nowrap cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>File in Zero-Knowledge Intake</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
