import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Filter,
  Lock,
  Search,
  Shield,
} from 'lucide-react';
import {
  PIPELINE_STAGES,
  PROVINCES,
  REPORT_CATEGORIES,
  type AccountabilityMetrics,
  type IncidentReport,
  type Province,
  type ReportCategory,
  type ReportStatus,
} from '../types/civic';
import { computeAccountabilityMetrics, filterReports } from '../utils/metrics';

interface MetricsDashboardViewProps {
  reports: IncidentReport[];
  globalMetrics: AccountabilityMetrics;
  wsConnected: boolean;
  onUpdateStatus: (reportId: string, status: ReportStatus) => Promise<IncidentReport>;
  onInspectCode: (trackingCode: string) => void;
}

const STATUS_OPTIONS: ReportStatus[] = ['Submitted', 'Under Review', 'Escalated', 'Resolved'];

export function MetricsDashboardView({
  reports,
  globalMetrics,
  wsConnected,
  onUpdateStatus,
  onInspectCode,
}: MetricsDashboardViewProps) {
  const [selectedProvince, setSelectedProvince] = useState<'All' | Province>('All');
  const [selectedCategory, setSelectedCategory] = useState<'All' | ReportCategory>('All');
  const [selectedStatus, setSelectedStatus] = useState<'All' | ReportStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const filteredReports = useMemo(
    () =>
      filterReports(reports, {
        province: selectedProvince,
        category: selectedCategory,
        status: selectedStatus,
        search: searchQuery,
      }),
    [reports, selectedProvince, selectedCategory, selectedStatus, searchQuery]
  );

  const activeMetrics = useMemo(() => {
    const isUnfiltered =
      selectedProvince === 'All' &&
      selectedCategory === 'All' &&
      selectedStatus === 'All' &&
      !searchQuery.trim();
    if (isUnfiltered) return globalMetrics;
    return computeAccountabilityMetrics(filteredReports);
  }, [filteredReports, globalMetrics, selectedProvince, selectedCategory, selectedStatus, searchQuery]);

  const maxDailyVal = useMemo(() => {
    const peak = Math.max(
      1,
      ...activeMetrics.dailySeries.map((d) => Math.max(d.reported, d.resolved))
    );
    return peak;
  }, [activeMetrics.dailySeries]);

  const maxProvinceTotal = useMemo(() => {
    return Math.max(1, ...activeMetrics.byProvince.map((p) => p.total));
  }, [activeMetrics.byProvince]);

  const maxBucketCount = useMemo(() => {
    return Math.max(1, ...activeMetrics.responseBuckets.map((b) => b.count));
  }, [activeMetrics.responseBuckets]);

  const handleStatusChange = async (reportId: string, nextStatus: ReportStatus) => {
    setUpdatingId(reportId);
    try {
      await onUpdateStatus(reportId, nextStatus);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'TrackingCode',
      'Category',
      'Province',
      'Municipality',
      'Urgency',
      'Status',
      'PipelineStage',
      'FactTier',
      'ResponseHours',
      'ZeroKnowledge',
      'CreatedAt',
    ].join(',');
    const rows = filteredReports.map((r) =>
      [
        r.trackingCode,
        `"${r.category}"`,
        `"${r.province}"`,
        `"${r.municipality.replace(/"/g, '""')}"`,
        `"${r.urgency}"`,
        r.status,
        `"${r.pipelineStage}"`,
        `"${r.factTier}"`,
        r.responseHours ?? '',
        r.isZeroKnowledge ? 'true' : 'false',
        r.createdAt,
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'gbv_gcl_accountability_ledger.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderStatusIcon = (status: ReportStatus) => {
    if (status === 'Resolved') {
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#10B981] shrink-0" />;
    }
    if (status === 'Escalated') {
      return <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />;
    }
    return <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-[#D4AF37] shrink-0" />;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/30 bg-white dark:bg-[#12141A] p-6 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-[#D4AF37] mb-1">
            Real-Time Public Transparency Ledger · {wsConnected ? 'Live Stream Active' : 'Synchronizing'}
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA]">
            Accountability Metrics &amp; 7-Stage Pipeline
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-stone-600 dark:text-stone-400">
            Track reported GBV &amp; government corruption cases, resolution velocity, and official fact verification across all 9 provinces.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#090A0D] bg-[#D4AF37] hover:brightness-105 rounded-lg self-start whitespace-nowrap cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Export Filtered CSV</span>
        </button>
      </div>

      {/* 7-Stage Public Accountability Pipeline */}
      <section className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Public-Interest Case Progression Pipeline
          </h2>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            Allegations separated from Verified Official Findings
          </span>
        </div>
        <div className="overflow-x-auto pb-1">
          <div className="min-w-[660px] grid grid-cols-7 gap-2">
            {PIPELINE_STAGES.map((stage, i) => {
              const count = filteredReports.filter((r) => r.pipelineStage === stage).length;
              return (
                <div
                  key={stage}
                  className={`rounded-lg border p-2.5 text-center ${
                    stage === 'Resolved'
                      ? 'border-emerald-500/40 bg-emerald-50/70 dark:bg-[#10B981]/10'
                      : 'border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-[#090A0D]'
                  }`}
                >
                  <div className="text-[10px] font-mono text-stone-500 dark:text-stone-400">0{i + 1}</div>
                  <div className="text-[11px] font-semibold text-stone-900 dark:text-[#F4F1EA] truncate mt-0.5">
                    {stage}
                  </div>
                  <div className="font-mono text-sm font-bold text-amber-800 dark:text-[#D4AF37] tabular-nums mt-0.5">
                    {count}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section aria-label="Key accountability metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">Total Reported Cases</p>
          <p className="text-3xl font-display font-bold text-stone-950 dark:text-[#F4F1EA] font-mono tabular-nums mt-2" data-testid="kpi-total-reports">
            {activeMetrics.totalReports}
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5 font-mono tabular-nums">
            {activeMetrics.activeCount} active · {activeMetrics.escalatedCount} escalated
          </p>
        </div>

        <div className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">Resolved Incidents</p>
          <p className="text-3xl font-display font-bold text-emerald-700 dark:text-[#10B981] font-mono tabular-nums mt-2" data-testid="kpi-resolved-count">
            {activeMetrics.resolvedCount}
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5 font-mono tabular-nums">
            {activeMetrics.resolutionRatePct}% resolution rate
          </p>
        </div>

        <div className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">Response Velocity</p>
          <p className="text-3xl font-display font-bold text-amber-700 dark:text-[#D4AF37] font-mono tabular-nums mt-2">
            {activeMetrics.medianResponseHours}h
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5 font-mono tabular-nums">
            Median · {activeMetrics.avgResponseHours}h mean response
          </p>
        </div>

        <div className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">Anonymous Protected</p>
          <p className="text-3xl font-display font-bold text-stone-950 dark:text-[#F4F1EA] font-mono tabular-nums mt-2">
            {activeMetrics.anonymousCount}
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5">
            Zero-knowledge AES-GCM intake
          </p>
        </div>
      </section>

      {/* Filter Bar */}
      <section aria-label="Filter metrics and ledger" className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search reports by tracking code or municipality"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tracking code or municipality..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            />
          </div>

          <select
            aria-label="Filter by province"
            value={selectedProvince}
            onChange={(e) => setSelectedProvince(e.target.value as 'All' | Province)}
            className="px-3 py-2 text-xs sm:text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
          >
            <option value="All">All Provinces</option>
            {PROVINCES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value as 'All' | ReportCategory)}
            className="px-3 py-2 text-xs sm:text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
          >
            <option value="All">All Categories</option>
            {REPORT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by status"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as 'All' | ReportStatus)}
              className="flex-1 px-3 py-2 text-xs sm:text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            >
              <option value="All">All Statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {(selectedProvince !== 'All' ||
              selectedCategory !== 'All' ||
              selectedStatus !== 'All' ||
              searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedProvince('All');
                  setSelectedCategory('All');
                  setSelectedStatus('All');
                  setSearchQuery('');
                }}
                className="px-3 py-2 text-xs font-medium text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-white/15 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Interactive Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-stone-950 dark:text-[#F4F1EA]">
                7-Day Intake vs. Resolution Trend
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Hover bars to inspect daily incident intake and resolved case closures.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-stone-600 dark:text-stone-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#D4AF37]" />
                Reported
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" />
                Resolved
              </span>
            </div>
          </div>

          <div className="relative pt-2">
            {hoveredDayIdx !== null && activeMetrics.dailySeries[hoveredDayIdx] && (
              <div className="mb-2 px-3 py-1.5 bg-[#D4AF37] text-[#090A0D] rounded-lg text-xs font-mono font-semibold inline-flex items-center gap-3 tabular-nums">
                <span>{activeMetrics.dailySeries[hoveredDayIdx].label}</span>
                <span>Reported: {activeMetrics.dailySeries[hoveredDayIdx].reported}</span>
                <span>Resolved: {activeMetrics.dailySeries[hoveredDayIdx].resolved}</span>
              </div>
            )}

            <svg
              viewBox="0 0 640 220"
              className="w-full h-56 overflow-visible"
              role="img"
              aria-label="7-day incident intake and resolution bar chart"
            >
              {(maxDailyVal <= 4
                ? Array.from({ length: maxDailyVal + 1 }, (_, i) => i)
                : [0, Math.round(maxDailyVal / 2), maxDailyVal]
              ).map((val) => {
                const step = val / maxDailyVal;
                const y = 180 - step * 145;
                return (
                  <g key={val}>
                    <line
                      x1={32}
                      y1={y}
                      x2={624}
                      y2={y}
                      stroke="currentColor"
                      className="text-stone-200 dark:text-white/10"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={24}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-stone-400 text-[11px] font-mono"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {activeMetrics.dailySeries.map((day, idx) => {
                const groupX = 52 + idx * 82;
                const repH = (day.reported / maxDailyVal) * 145;
                const resH = (day.resolved / maxDailyVal) * 145;

                return (
                  <g
                    key={day.date}
                    onMouseEnter={() => setHoveredDayIdx(idx)}
                    onMouseLeave={() => setHoveredDayIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect x={groupX - 8} y={24} width={60} height={160} fill="transparent" />
                    <rect
                      x={groupX}
                      y={180 - Math.max(2, repH)}
                      width={20}
                      height={Math.max(2, repH)}
                      rx={3}
                      className="fill-amber-600 dark:fill-[#D4AF37] transition-opacity hover:opacity-85"
                    />
                    <rect
                      x={groupX + 24}
                      y={180 - Math.max(2, resH)}
                      width={20}
                      height={Math.max(2, resH)}
                      rx={3}
                      className="fill-emerald-600 dark:fill-[#10B981] transition-opacity hover:opacity-85"
                    />
                    <text
                      x={groupX + 22}
                      y={202}
                      textAnchor="middle"
                      className="fill-stone-500 dark:fill-stone-400 text-[11px]"
                    >
                      {day.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5 sm:p-6 space-y-6">
          <div>
            <h2 className="text-base font-display font-bold text-stone-950 dark:text-[#F4F1EA]">
              Category Distribution
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mb-3">
              Share of tracked incidents across GBV and GCL domains.
            </p>
            <div className="space-y-2.5">
              {activeMetrics.byCategory.map((item) => (
                <button
                  key={item.category}
                  type="button"
                  onClick={() =>
                    setSelectedCategory((cur) => (cur === item.category ? 'All' : item.category))
                  }
                  className="w-full text-left group cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-stone-800 dark:text-stone-200 group-hover:text-[#D4AF37]">
                      {item.category}
                    </span>
                    <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400">
                      {item.count} ({item.sharePct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-stone-100 dark:bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-600 dark:bg-[#D4AF37] transition-all"
                      style={{ width: `${Math.max(item.count > 0 ? 4 : 0, item.sharePct)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-stone-200 dark:border-white/10">
            <h3 className="text-sm font-display font-bold text-stone-950 dark:text-[#F4F1EA] mb-2">
              Response Time Distribution
            </h3>
            <div className="grid grid-cols-4 gap-2 items-end h-24 pt-2">
              {activeMetrics.responseBuckets.map((bucket) => {
                const heightPct = Math.round((bucket.count / maxBucketCount) * 100);
                return (
                  <div key={bucket.label} className="flex flex-col items-center justify-end h-full gap-1">
                    <span className="text-[11px] font-mono tabular-nums text-stone-600 dark:text-stone-300">
                      {bucket.count}
                    </span>
                    <div className="w-full bg-stone-100 dark:bg-white/10 rounded-t h-14 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-emerald-600 dark:bg-[#10B981] rounded-t"
                        style={{ height: `${Math.max(bucket.count > 0 ? 12 : 0, heightPct)}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400">
                      {bucket.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Provincial Accountability Chart */}
      <section className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-display font-bold text-stone-950 dark:text-[#F4F1EA]">
              Provincial Accountability Breakdown
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Click any province row to filter the case ledger below.
            </p>
          </div>
          {selectedProvince !== 'All' && (
            <button
              type="button"
              onClick={() => setSelectedProvince('All')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-[#D4AF37] hover:underline cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Clear Province ({selectedProvince})</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3">
          {activeMetrics.byProvince
            .filter((p) => p.total > 0 || selectedProvince === p.province)
            .map((row) => {
              const totalW = (row.total / maxProvinceTotal) * 100;
              const resolvedW = row.total > 0 ? (row.resolved / row.total) * 100 : 0;
              const isSelected = selectedProvince === row.province;

              return (
                <button
                  key={row.province}
                  type="button"
                  onClick={() =>
                    setSelectedProvince((cur) => (cur === row.province ? 'All' : row.province))
                  }
                  className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-amber-50 dark:bg-[#D4AF37]/10 border-amber-400/50 dark:border-[#D4AF37]/40'
                      : 'border-transparent hover:bg-stone-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-stone-900 dark:text-[#F4F1EA]">
                      {row.province}
                    </span>
                    <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400">
                      {row.resolved}/{row.total} resolved · {row.avgResponseHours}h avg
                    </span>
                  </div>
                  <div className="h-2.5 bg-stone-100 dark:bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-600/80 dark:bg-[#D4AF37]/80 rounded-full overflow-hidden"
                      style={{ width: `${Math.max(4, totalW)}%` }}
                    >
                      <div
                        className="h-full bg-emerald-600 dark:bg-[#10B981]"
                        style={{ width: `${resolvedW}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
        </div>
      </section>

      {/* Public Accountability Case Ledger */}
      <section className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 dark:border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#D4AF37]" />
            <h2 className="text-base font-display font-bold text-stone-950 dark:text-[#F4F1EA]">
              Public Transparency Case Ledger ({filteredReports.length})
            </h2>
          </div>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            PII stripped · Zero-knowledge verified
          </span>
        </div>

        {filteredReports.length === 0 ? (
          <div className="p-8 text-center text-sm text-stone-500 dark:text-stone-400">
            No cases match the active filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-white/10 text-[11px] font-semibold text-stone-500 dark:text-stone-400 bg-stone-50 dark:bg-[#090A0D]">
                  <th className="py-3 px-4">Tracking Code</th>
                  <th className="py-3 px-4">Case Summary &amp; Fact Tier</th>
                  <th className="py-3 px-4">Province &amp; Municipality</th>
                  <th className="py-3 px-4">Pipeline Stage</th>
                  <th className="py-3 px-4 text-right">Response</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-white/10 text-xs sm:text-sm">
                {filteredReports.map((report) => (
                  <tr
                    key={report.id}
                    className="hover:bg-stone-50/80 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-amber-800 dark:text-[#D4AF37] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        {report.isZeroKnowledge && (
                          <Lock className="w-3 h-3 text-emerald-600 dark:text-[#10B981]" aria-label="Encrypted" />
                        )}
                        {report.trackingCode}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <p className="font-medium text-stone-900 dark:text-[#F4F1EA] truncate">
                        {report.title}
                      </p>
                      <p className="text-[11px] font-mono text-stone-500 dark:text-stone-400 truncate">
                        {report.factTier} · {report.urgency}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-stone-700 dark:text-stone-300 whitespace-nowrap">
                      {report.province} · {report.municipality}
                    </td>
                    <td className="py-3 px-4 text-stone-600 dark:text-stone-300 whitespace-nowrap font-mono text-xs">
                      {report.pipelineStage}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300 whitespace-nowrap">
                      {report.responseHours !== null ? `${report.responseHours}h` : 'Pending'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {renderStatusIcon(report.status)}
                        <select
                          aria-label={`Update status for ${report.trackingCode}`}
                          value={report.status}
                          disabled={updatingId === report.id}
                          onChange={(e) =>
                            handleStatusChange(report.id, e.target.value as ReportStatus)
                          }
                          className="text-xs font-medium bg-transparent border border-stone-200 dark:border-white/15 rounded px-2 py-1 text-stone-900 dark:text-[#F4F1EA]"
                        >
                          {STATUS_OPTIONS.map((s) => (
                            <option key={s} value={s} className="bg-white dark:bg-[#12141A]">
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectCode(report.trackingCode)}
                        className="text-xs font-semibold text-emerald-700 dark:text-[#10B981] hover:underline cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
