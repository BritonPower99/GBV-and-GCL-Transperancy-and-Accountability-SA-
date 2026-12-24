import React, { useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, FileCheck2, Search, ShieldAlert } from 'lucide-react';
import type { EvidenceRecord, GovernanceConfig, Province } from '../types/civic';
import { PROVINCES } from '../types/civic';

interface EvidenceCentreViewProps {
  evidence: EvidenceRecord[];
  governance: GovernanceConfig;
  onInspectCode: (code: string) => void;
}

export function EvidenceCentreView({
  evidence,
  governance,
  onInspectCode,
}: EvidenceCentreViewProps) {
  const [tab, setTab] = useState<'all' | 'verified' | 'allegation'>('all');
  const [provinceFilter, setProvinceFilter] = useState<Province | 'All'>('All');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evidence.filter((rec) => {
      if (tab === 'verified' && rec.classification === 'Allegation — Unverified') return false;
      if (tab === 'allegation' && rec.classification !== 'Allegation — Unverified') return false;
      if (provinceFilter !== 'All' && rec.province !== provinceFilter) return false;
      if (q) {
        const hay = `${rec.title} ${rec.trackingCode} ${rec.sourceRef} ${rec.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [evidence, provinceFilter, search, tab]);

  const verifiedCount = evidence.filter((e) => e.classification !== 'Allegation — Unverified').length;
  const allegationCount = evidence.filter((e) => e.classification === 'Allegation — Unverified').length;

  return (
    <div className="space-y-6">
      {/* Header & Mandatory Separation Notice */}
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/30 bg-white dark:bg-[#12141A] p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-[#D4AF37]">
              Evidence Centre &amp; Source Verification
            </div>
            <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA] mt-1">
              Public Records, Timelines &amp; Checksums
            </h1>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
            <div className="px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-50 dark:bg-[#10B981]/10 text-emerald-800 dark:text-[#10B981]">
              {verifiedCount} Verified / Corroborated
            </div>
            <div className="px-3 py-2 rounded-lg border border-amber-400/50 bg-amber-50 dark:bg-[#D4AF37]/10 text-amber-900 dark:text-[#D4AF37]">
              {allegationCount} Allegations Under Review
            </div>
          </div>
        </div>

        <p className="text-xs text-stone-600 dark:text-stone-400 border-t border-stone-200 dark:border-white/10 pt-3">
          {governance.allegationNotice}
        </p>

        {/* Controls */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-stone-200 dark:border-white/10 p-1 bg-stone-50 dark:bg-[#090A0D]">
            {(
              [
                { id: 'all', label: 'All Records' },
                { id: 'verified', label: 'Verified Findings' },
                { id: 'allegation', label: 'Unverified Allegations' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  tab === item.id
                    ? 'bg-white dark:bg-[#181B23] text-stone-900 dark:text-[#D4AF37] shadow-sm'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tracking code, tender reference, or keyword..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D] text-stone-900 dark:text-[#F4F1EA]"
            />
          </div>

          <select
            value={provinceFilter}
            onChange={(e) => setProvinceFilter(e.target.value as Province | 'All')}
            aria-label="Filter evidence by province"
            className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D] text-stone-900 dark:text-[#F4F1EA]"
          >
            <option value="All">All Provinces</option>
            {PROVINCES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Evidence Records List */}
      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-8 text-center text-sm text-stone-500 dark:text-stone-400">
            No matching public evidence records found for this filter.
          </div>
        ) : (
          filtered.map((rec) => {
            const isVerified = rec.classification !== 'Allegation — Unverified';
            return (
              <article
                key={rec.id}
                className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          isVerified
                            ? 'text-emerald-700 dark:text-[#10B981]'
                            : 'text-amber-700 dark:text-[#D4AF37]'
                        }`}
                      >
                        {isVerified ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        )}
                        {rec.classification}
                      </span>
                      <span className="text-stone-400">·</span>
                      <button
                        type="button"
                        onClick={() => onInspectCode(rec.trackingCode)}
                        className="text-amber-800 dark:text-[#D4AF37] hover:underline font-semibold cursor-pointer"
                      >
                        {rec.trackingCode}
                      </button>
                      <span className="text-stone-400">·</span>
                      <span className="text-stone-500 dark:text-stone-400">{rec.province}</span>
                      <span className="text-stone-400">·</span>
                      <span className="text-stone-500 dark:text-stone-400">{rec.category}</span>
                    </div>
                    <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-[#F4F1EA]">
                      {rec.title}
                    </h2>
                  </div>

                  {rec.externalUrl && (
                    <a
                      href={rec.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-[#10B981] hover:underline shrink-0"
                    >
                      <span>Source Document</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  {rec.summary}
                </p>

                {/* Timeline */}
                {rec.timeline.length > 0 && (
                  <div className="border-t border-stone-200 dark:border-white/10 pt-3 space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Verification Timeline
                    </div>
                    <ol className="space-y-1.5">
                      {rec.timeline.map((step, i) => (
                        <li key={i} className="flex items-start gap-3 text-xs">
                          <span className="font-mono text-amber-800 dark:text-[#D4AF37] shrink-0 tabular-nums">
                            {step.date}
                          </span>
                          <span className="text-stone-700 dark:text-stone-300">{step.event}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                <div className="border-t border-stone-200 dark:border-white/10 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                  <span className="flex items-center gap-1.5">
                    <FileCheck2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                    Source: {rec.sourceRef} · Published by {rec.publishedBy}
                  </span>
                  <span className="font-mono truncate max-w-xs" title={rec.sha256Hash}>
                    SHA-256: {rec.sha256Hash.slice(0, 20)}...
                  </span>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
