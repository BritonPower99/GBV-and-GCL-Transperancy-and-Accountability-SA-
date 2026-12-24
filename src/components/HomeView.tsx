import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  FileCheck2,
  HeartHandshake,
  Lock,
  PhoneCall,
  Play,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { INTEREST_OPTIONS } from '../data/seedData';
import {
  PIPELINE_STAGES,
  type AccountabilityMetrics,
  type CivicPost,
  type GovernanceConfig,
  type IncidentReport,
  type UserProfile,
} from '../types/civic';
import { BrandLogo } from './BrandLogo';
import { CivicImage } from './CivicImage';
import type { AppView } from './TopNav';

interface HomeViewProps {
  posts: CivicPost[];
  reports: IncidentReport[];
  metrics: AccountabilityMetrics;
  governance: GovernanceConfig;
  profile: UserProfile;
  onToggleInterest: (interest: string) => void;
  onNavigate: (view: AppView) => void;
  onOpenReels: (postId: string) => void;
  onInspectCode: (code: string) => void;
}

export function HomeView({
  posts,
  reports,
  metrics,
  governance,
  profile,
  onToggleInterest,
  onNavigate,
  onOpenReels,
  onInspectCode,
}: HomeViewProps) {
  const [openFaqId, setOpenFaqId] = useState<string>(governance.faqs[0]?.id || 'faq-1');
  const [safetyModal, setSafetyModal] = useState<'support' | 'consent' | null>(null);

  const featuredReels = posts.filter((p) => p.mediaType === 'reel' || p.mediaType === 'audio').slice(0, 3);
  const topNewsPosts = posts.slice(0, 2);

  return (
    <div className="space-y-14 pb-10">
      {/* SECTION 1: HERO — Truth deserves a public record. */}
      <section className="relative overflow-hidden border-b border-stone-200 dark:border-white/10 bg-stone-100/70 dark:bg-[#0B0D12]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 right-0 w-[480px] h-[480px] rounded-full bg-[#D4AF37]/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-12 w-[360px] h-[360px] rounded-full bg-emerald-500/10 blur-3xl"
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center relative">
          <div className="lg:col-span-7 space-y-6">
            <div className="flex items-center gap-3">
              <BrandLogo size="lg" />
              <div className="text-xs font-mono uppercase tracking-[0.2em] text-amber-800 dark:text-[#D4AF37]">
                GBV &amp; GCL Transparency · South Africa
              </div>
            </div>

            <h1 className="font-editorial text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-stone-900 dark:text-[#F4F1EA] leading-[1.06]">
              Truth deserves a public record.
            </h1>

            <p className="text-base sm:text-lg text-stone-600 dark:text-stone-300 max-w-2xl leading-relaxed">
              A safer, POPIA-aligned South African workspace to report gender-based violence, document municipal
              corruption or lawlessness, verify public evidence, and track community accountability in real time.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('feed')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold bg-gradient-to-r from-[#D4AF37] to-[#B68E23] text-[#090A0D] hover:brightness-105 transition-all cursor-pointer"
              >
                <span>Explore the platform</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold border border-emerald-600/40 dark:border-[#10B981]/50 bg-emerald-50 dark:bg-[#10B981]/10 text-emerald-900 dark:text-[#10B981] hover:bg-emerald-100 dark:hover:bg-[#10B981]/20 transition-colors cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Zero-Knowledge Report</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-medium border border-stone-300 dark:border-white/15 text-stone-700 dark:text-stone-200 hover:bg-white dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                <span>Legal &amp; Reporting AI</span>
              </button>
            </div>

            <div className="pt-4 border-t border-stone-200 dark:border-white/10 grid grid-cols-3 gap-4 max-w-lg">
              <div>
                <div className="font-mono text-2xl font-bold text-stone-900 dark:text-[#F4F1EA] tabular-nums">
                  {metrics.totalReports}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400">Logged Cases</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-emerald-700 dark:text-[#10B981] tabular-nums">
                  {metrics.resolutionRatePct}%
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400">Resolution Rate</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-amber-700 dark:text-[#D4AF37] tabular-nums">
                  {metrics.avgResponseHours}h
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400">Avg. Triage Speed</div>
              </div>
            </div>
          </div>

          {/* Right Platform Live Dispatch & Oversight Preview Card */}
          <div className="lg:col-span-5">
            <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/30 bg-white dark:bg-[#12141A] p-5 shadow-xl shadow-black/5 dark:shadow-black/40 space-y-4">
              <div className="flex items-center justify-between border-b border-stone-200 dark:border-white/10 pb-3">
                <div className="text-xs font-mono uppercase tracking-wider text-amber-800 dark:text-[#D4AF37]">
                  Live Public Accountability Desk
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('metrics')}
                  className="text-xs font-medium text-emerald-700 dark:text-[#10B981] hover:underline"
                >
                  Open Ledger
                </button>
              </div>

              <div className="space-y-3 divide-y divide-stone-200 dark:divide-white/10">
                {reports.slice(0, 4).map((rep) => (
                  <div key={rep.id} className="pt-3 first:pt-0 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-mono text-stone-500 dark:text-stone-400">
                        <span className="text-amber-800 dark:text-[#D4AF37] font-semibold">{rep.trackingCode}</span>
                        <span>·</span>
                        <span>{rep.province}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onInspectCode(rep.trackingCode)}
                        className="text-sm font-medium text-stone-900 dark:text-[#F4F1EA] hover:text-[#D4AF37] text-left line-clamp-1 mt-0.5 cursor-pointer"
                      >
                        {rep.title}
                      </button>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                        {rep.factTier} · Stage: {rep.pipelineStage}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-mono font-semibold shrink-0 ${
                        rep.status === 'Resolved'
                          ? 'text-emerald-700 dark:text-[#10B981]'
                          : rep.status === 'Escalated'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-700 dark:text-[#D4AF37]'
                      }`}
                    >
                      {rep.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: TRUST & SAFETY — Your voice matters. Your safety comes first. */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#D4AF37]">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-900 dark:text-[#E5C158]">
            Your voice matters. Your safety comes first.
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            Zero-knowledge client encryption, POPIA privacy compliance, and clear separation between community
            allegations and verified official records.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-amber-300/60 dark:border-[#D4AF37]/40 bg-white dark:bg-[#12141A] p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="text-xs font-mono uppercase tracking-widest text-amber-700 dark:text-[#D4AF37]">
                Survivor &amp; Citizen Support
              </div>
              <h3 className="text-xl font-bold text-stone-900 dark:text-[#F4F1EA]">
                Find Support &amp; Safety Information
              </h3>
              <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                Immediate access to Thuthuzela Care Centres, 24/7 GBV Command Centre crisis routing, SAPS J88 protocol
                rights, and shelter coordination without needing to post publicly.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSafetyModal(safetyModal === 'support' ? null : 'support')}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-amber-400/50 dark:border-[#D4AF37]/50 text-amber-800 dark:text-[#D4AF37] hover:bg-amber-50 dark:hover:bg-[#D4AF37]/10 cursor-pointer"
              >
                {safetyModal === 'support' ? 'Hide Safety Directory' : 'View Emergency Contacts'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer"
              >
                Ask Legal Guidance AI
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-amber-300/60 dark:border-[#D4AF37]/40 bg-white dark:bg-[#12141A] p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="text-xs font-mono uppercase tracking-widest text-emerald-700 dark:text-[#10B981]">
                POPIA Act &amp; Whistleblower Shield
              </div>
              <h3 className="text-xl font-bold text-stone-900 dark:text-[#F4F1EA]">
                Know Your Consent &amp; Privacy Protections
              </h3>
              <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                {governance.popiaSummary}
              </p>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSafetyModal(safetyModal === 'consent' ? null : 'consent')}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-stone-300 dark:border-white/15 text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-white/[0.05] cursor-pointer"
              >
                {safetyModal === 'consent' ? 'Hide POPIA & Terms' : 'Read POPIA & FAQs'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#D4AF37] text-[#090A0D] cursor-pointer"
              >
                Start Encrypted Report
              </button>
            </div>
          </div>
        </div>

        {/* Emergency + PowerDevIntegrations Banner */}
        <div className="rounded-xl border border-amber-400/50 dark:border-[#D4AF37]/35 bg-amber-50/70 dark:bg-[#12141A] px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <PhoneCall className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-stone-800 dark:text-stone-200">
              <span className="font-semibold">If you are in immediate danger, contact emergency services right away:</span>{' '}
              SAPS <span className="font-mono font-semibold">10111</span> · GBV Command{' '}
              <span className="font-mono font-semibold">0800 428 428</span> · Platform Reporting Line{' '}
              <span className="font-mono font-semibold text-amber-800 dark:text-[#D4AF37]">
                {governance.powerDevCredit.reportingLinePhone}
              </span>
            </div>
          </div>
          <div className="text-xs text-stone-600 dark:text-stone-400 shrink-0 font-mono">
            Admin Desk: {governance.powerDevCredit.adminDeskPhone}
          </div>
        </div>

        {/* Expandable POPIA & FAQs Drawer */}
        {(safetyModal === 'consent' || safetyModal === 'support') && (
          <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-6 space-y-5">
            {safetyModal === 'support' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-lg border border-stone-200 dark:border-white/10">
                  <div className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">GBV Command Centre</div>
                  <div className="font-mono text-lg font-bold text-emerald-700 dark:text-[#10B981] mt-1">0800 428 428</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">24/7 crisis support · *120*7867#</div>
                </div>
                <div className="p-4 rounded-lg border border-stone-200 dark:border-white/10">
                  <div className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">Reporting Line</div>
                  <div className="font-mono text-lg font-bold text-amber-700 dark:text-[#D4AF37] mt-1">
                    {governance.powerDevCredit.reportingLinePhone}
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">Direct GBV &amp; GCL intake desk</div>
                </div>
                <div className="p-4 rounded-lg border border-stone-200 dark:border-white/10">
                  <div className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">Admin Desk</div>
                  <div className="font-mono text-lg font-bold text-amber-700 dark:text-[#D4AF37] mt-1">
                    {governance.powerDevCredit.adminDeskPhone}
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">{governance.powerDevCredit.email}</div>
                </div>
                <div className="p-4 rounded-lg border border-stone-200 dark:border-white/10">
                  <div className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">Anti-Corruption Hotline</div>
                  <div className="font-mono text-lg font-bold text-emerald-700 dark:text-[#10B981] mt-1">0800 701 701</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">IPID: 012 399 0000</div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="text-sm font-semibold text-stone-900 dark:text-[#F4F1EA]">
                  {governance.popiaPolicyTitle}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                  {governance.termsSummary}
                </p>
                <div className="divide-y divide-stone-200 dark:divide-white/10">
                  {governance.faqs.map((faq) => {
                    const isOpen = openFaqId === faq.id;
                    return (
                      <div key={faq.id} className="py-3">
                        <button
                          type="button"
                          onClick={() => setOpenFaqId(isOpen ? '' : faq.id)}
                          className="w-full flex items-center justify-between text-left text-xs font-semibold text-stone-900 dark:text-[#F4F1EA] cursor-pointer"
                        >
                          <span>{faq.question}</span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                          />
                        </button>
                        {isOpen && (
                          <p className="mt-2 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                            {faq.answer}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* SECTION 3: COMMUNITY FEED & INTEREST PERSONALIZATION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-6 space-y-5">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-[#D4AF37]">
              Personalize Your Civic Stream
            </div>
            <h2 className="text-xl font-bold text-stone-900 dark:text-[#F4F1EA] mt-1">
              Choose Your Interests
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
              Select the South African transparency and survivor-support streams you want prioritized in your feed.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {INTEREST_OPTIONS.map((interest) => {
              const selected = profile.interests.includes(interest);
              return (
                <button
                  key={interest}
                  type="button"
                  onClick={() => onToggleInterest(interest)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-emerald-500/50 dark:border-[#10B981]/50 bg-emerald-50 dark:bg-[#10B981]/15 text-emerald-900 dark:text-[#10B981]'
                      : 'border-stone-200 dark:border-white/10 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                      selected
                        ? 'bg-emerald-600 dark:bg-[#10B981] border-transparent text-white dark:text-[#090A0D]'
                        : 'border-stone-300 dark:border-white/25'
                    }`}
                  >
                    {selected && <Check className="w-3 h-3" />}
                  </span>
                  <span className="truncate">{interest}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('feed')}
            className="w-full py-2.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-[#D4AF37] to-[#B68E23] text-[#090A0D] hover:brightness-105 cursor-pointer"
          >
            Open Community Social Dashboard
          </button>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-stone-900 dark:text-[#F4F1EA]">
                Recent Community Dispatches
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Verified source labels and explicit allegation markings enforced on every post.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('feed')}
              className="text-xs font-semibold text-amber-700 dark:text-[#D4AF37] hover:underline"
            >
              View All ({posts.length})
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {topNewsPosts.map((post) => (
              <article
                key={post.id}
                className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] overflow-hidden flex flex-col"
              >
                {post.mediaUrl && (
                  <div className="aspect-[16/9] bg-stone-900 overflow-hidden">
                    <CivicImage
                      src={post.mediaUrl}
                      alt={post.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span
                        className={
                          post.factClassification.startsWith('Verified')
                            ? 'text-emerald-700 dark:text-[#10B981]'
                            : 'text-amber-700 dark:text-[#D4AF37]'
                        }
                      >
                        {post.factClassification}
                      </span>
                      <span className="text-stone-500 dark:text-stone-400">{post.province}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-stone-900 dark:text-[#F4F1EA] mt-1.5 line-clamp-2">
                      {post.title}
                    </h3>
                    <p className="text-xs text-stone-600 dark:text-stone-400 mt-1 line-clamp-2">
                      {post.content}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-stone-200 dark:border-white/10 text-[11px] text-stone-500 dark:text-stone-400">
                    <span>{post.authorName}</span>
                    <span className="font-mono tabular-nums">
                      {post.likesCount} likes · {post.commentsCount} replies
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 4: REELS & DEEP ONLINE RESEARCH — Stories that inform. Voices that matter. */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-900 dark:text-[#E5C158]">
                Stories that inform. Voices that matter.
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 mt-1">
                Short investigative reels, Dailymotion civic streams, audio voice briefings, and live Google Search
                deep research on South African GBV &amp; GCL laws.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reels')}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] shrink-0 cursor-pointer"
            >
              Open Reels &amp; Deep Search
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {featuredReels.map((reel) => (
              <button
                key={reel.id}
                type="button"
                onClick={() => onOpenReels(reel.id)}
                className="group text-left rounded-xl border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-[#090A0D] p-4 hover:border-[#D4AF37]/50 transition-colors cursor-pointer space-y-3"
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-stone-500 dark:text-stone-400">
                  <span className="text-amber-700 dark:text-[#D4AF37] uppercase">
                    {reel.mediaType === 'audio' ? 'Audio Brief' : 'Investigative Reel'}
                  </span>
                  <span>{reel.reelDurationSec || reel.audioDurationSec || 24}s</span>
                </div>
                <div className="text-sm font-semibold text-stone-900 dark:text-[#F4F1EA] group-hover:text-[#D4AF37] line-clamp-2">
                  {reel.title}
                </div>
                <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-[#10B981] font-medium">
                  <Play className="w-3.5 h-3.5" />
                  <span>Watch / Listen now</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 5: ACCOUNTABILITY PIPELINE — Follow the record. See what changes. */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/30 bg-white dark:bg-[#12141A] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-stone-500 dark:text-stone-400">
                Public-Interest Accountability
              </div>
              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-900 dark:text-[#F4F1EA] mt-1">
                Follow the record. See what changes.
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('evidence')}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#D4AF37] text-[#090A0D] cursor-pointer"
              >
                Open Evidence Centre
              </button>
              <button
                type="button"
                onClick={() => onNavigate('metrics')}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-stone-300 dark:border-white/15 text-stone-800 dark:text-stone-200 cursor-pointer"
              >
                Analytics Dashboard
              </button>
            </div>
          </div>

          {/* 7-Stage Pipeline */}
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[680px] grid grid-cols-7 gap-2">
              {PIPELINE_STAGES.map((stage, idx) => {
                const stageCount = reports.filter((r) => r.pipelineStage === stage).length;
                return (
                  <div
                    key={stage}
                    className={`rounded-lg border p-3 text-center ${
                      idx <= 2
                        ? 'border-amber-400/60 dark:border-[#D4AF37]/50 bg-amber-50/70 dark:bg-[#D4AF37]/10'
                        : stage === 'Resolved'
                          ? 'border-emerald-500/50 dark:border-[#10B981]/50 bg-emerald-50/70 dark:bg-[#10B981]/10'
                          : 'border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-[#090A0D]'
                    }`}
                  >
                    <div className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                      0{idx + 1}
                    </div>
                    <div className="text-[11px] font-semibold text-stone-900 dark:text-[#F4F1EA] mt-1 truncate">
                      {stage}
                    </div>
                    <div className="font-mono text-xs font-bold text-amber-800 dark:text-[#D4AF37] mt-1 tabular-nums">
                      {stageCount}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-stone-200 dark:border-white/10 text-xs">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-[#D4AF37] shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-stone-900 dark:text-[#F4F1EA]">Allegations — Unverified:</span>{' '}
                <span className="text-stone-600 dark:text-stone-400">
                  {governance.allegationNotice}
                </span>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileCheck2 className="w-4 h-4 text-emerald-700 dark:text-[#10B981] shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-stone-900 dark:text-[#F4F1EA]">Verified Official Findings:</span>{' '}
                <span className="text-stone-600 dark:text-stone-400">
                  Corroborated via PAIA tender logs, court directives, or official compliance receipts with SHA-256 verification.
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 6: SUPPORT & JOIN — A platform built around people, evidence and care. */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-8">
        <div className="space-y-2 max-w-2xl mx-auto">
          <BrandLogo size="md" animated={false} />
          <div className="flex justify-center">
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-900 dark:text-[#F4F1EA]">
              A platform built around people, evidence and care.
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
          <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-6 space-y-3">
            <ShieldCheck className="w-6 h-6 text-[#D4AF37]" />
            <h3 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">Safer reporting</h3>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              Privacy-first AES-GCM-256 encrypted reporting options and clear POPIA consent at every step.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="text-xs font-semibold text-emerald-700 dark:text-[#10B981] hover:underline cursor-pointer"
            >
              File an anonymous report
            </button>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-6 space-y-3">
            <Scale className="w-6 h-6 text-[#D4AF37]" />
            <h3 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">Verified information</h3>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              Source labels, abuse moderation controls, and SHA-256 evidence-aware publishing across all 9 provinces.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('evidence')}
              className="text-xs font-semibold text-emerald-700 dark:text-[#10B981] hover:underline cursor-pointer"
            >
              Inspect public Evidence Centre
            </button>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-6 space-y-3">
            <HeartHandshake className="w-6 h-6 text-[#D4AF37]" />
            <h3 className="text-base font-bold text-stone-900 dark:text-[#F4F1EA]">Support pathways</h3>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              Connect people directly to trauma desks, legal aid volunteers, and live community support channels.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="text-xs font-semibold text-emerald-700 dark:text-[#10B981] hover:underline cursor-pointer"
            >
              Join live support channels
            </button>
          </div>
        </div>

        {/* PowerDevIntegrations Attribution Block */}
        <div className="pt-4 border-t border-stone-200 dark:border-white/10 text-xs text-stone-500 dark:text-stone-400 space-y-1">
          <div className="font-mono uppercase tracking-widest text-amber-800 dark:text-[#D4AF37]">
            {governance.powerDevCredit.studio} · {governance.powerDevCredit.established}
          </div>
          <div>
            Support Email: <span className="font-mono">{governance.powerDevCredit.email}</span> · Admin Desk:{' '}
            <span className="font-mono">{governance.powerDevCredit.adminDeskPhone}</span> · Reporting Line:{' '}
            <span className="font-mono">{governance.powerDevCredit.reportingLinePhone}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
