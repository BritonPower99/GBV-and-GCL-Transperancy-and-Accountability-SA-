import {
  PROVINCES,
  REPORT_CATEGORIES,
  type AccountabilityMetrics,
  type IncidentReport,
  type Province,
  type ReportCategory,
  type ReportStatus,
} from '../types/civic';

export interface ReportFilters {
  province?: Province | 'All';
  category?: ReportCategory | 'All';
  status?: ReportStatus | 'All';
  search?: string;
}

export function filterReports(reports: IncidentReport[], filters: ReportFilters): IncidentReport[] {
  const query = (filters.search || '').trim().toLowerCase();
  return reports.filter((report) => {
    if (filters.province && filters.province !== 'All' && report.province !== filters.province) {
      return false;
    }
    if (filters.category && filters.category !== 'All' && report.category !== filters.category) {
      return false;
    }
    if (filters.status && filters.status !== 'All' && report.status !== filters.status) {
      return false;
    }
    if (query) {
      const hay = `${report.trackingCode} ${report.title} ${report.municipality} ${report.province} ${report.category}`.toLowerCase();
      if (!hay.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(1));
  }
  return Number(sorted[mid].toFixed(1));
}

export function computeAccountabilityMetrics(
  reports: IncidentReport[],
  referenceNow: Date = new Date()
): AccountabilityMetrics {
  const totalReports = reports.length;
  const resolvedReports = reports.filter((r) => r.status === 'Resolved');
  const resolvedCount = resolvedReports.length;
  const escalatedCount = reports.filter((r) => r.status === 'Escalated').length;
  const activeCount = reports.filter((r) => r.status !== 'Resolved').length;
  const anonymousCount = reports.filter((r) => r.isAnonymous).length;

  const resolutionRatePct = totalReports > 0 ? Number(((resolvedCount / totalReports) * 100).toFixed(1)) : 0;

  const responseHoursList = reports
    .map((r) => r.responseHours)
    .filter((h): h is number => typeof h === 'number' && Number.isFinite(h) && h >= 0);

  const avgResponseHours =
    responseHoursList.length > 0
      ? Number((responseHoursList.reduce((acc, h) => acc + h, 0) / responseHoursList.length).toFixed(1))
      : 0;
  const medianResponseHours = computeMedian(responseHoursList);

  const byProvince = PROVINCES.map((province) => {
    const matching = reports.filter((r) => r.province === province);
    const resolved = matching.filter((r) => r.status === 'Resolved').length;
    const escalated = matching.filter((r) => r.status === 'Escalated').length;
    const hours = matching
      .map((r) => r.responseHours)
      .filter((h): h is number => typeof h === 'number' && Number.isFinite(h) && h >= 0);
    const avg = hours.length > 0 ? Number((hours.reduce((a, b) => a + b, 0) / hours.length).toFixed(1)) : 0;
    return {
      province,
      total: matching.length,
      resolved,
      escalated,
      avgResponseHours: avg,
    };
  }).sort((a, b) => b.total - a.total);

  const byCategory = REPORT_CATEGORIES.map((category) => {
    const matching = reports.filter((r) => r.category === category);
    const resolved = matching.filter((r) => r.status === 'Resolved').length;
    const sharePct = totalReports > 0 ? Number(((matching.length / totalReports) * 100).toFixed(1)) : 0;
    return {
      category,
      count: matching.length,
      resolved,
      sharePct,
    };
  });

  const statuses: ReportStatus[] = ['Submitted', 'Under Review', 'Escalated', 'Resolved'];
  const byStatus = statuses.map((status) => ({
    status,
    count: reports.filter((r) => r.status === status).length,
  }));

  // 7-day rolling window ending at referenceNow
  const dailySeries: AccountabilityMetrics['dailySeries'] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(referenceNow);
    day.setUTCHours(0, 0, 0, 0);
    day.setUTCDate(day.getUTCDate() - offset);
    const isoDate = day.toISOString().slice(0, 10);
    const label = day.toLocaleDateString('en-ZA', { month: 'short', day: 'numeric', timeZone: 'UTC' });

    const reported = reports.filter((r) => r.createdAt.slice(0, 10) === isoDate).length;
    const resolved = reports.filter(
      (r) => r.status === 'Resolved' && r.updatedAt.slice(0, 10) === isoDate
    ).length;

    dailySeries.push({ date: isoDate, label, reported, resolved });
  }

  const responseBuckets = [
    { label: '< 12h', count: responseHoursList.filter((h) => h < 12).length },
    { label: '12–24h', count: responseHoursList.filter((h) => h >= 12 && h < 24).length },
    { label: '24–72h', count: responseHoursList.filter((h) => h >= 24 && h < 72).length },
    { label: '72h+', count: responseHoursList.filter((h) => h >= 72).length },
  ];

  return {
    totalReports,
    resolvedCount,
    activeCount,
    escalatedCount,
    anonymousCount,
    resolutionRatePct,
    avgResponseHours,
    medianResponseHours,
    byProvince,
    byCategory,
    byStatus,
    dailySeries,
    responseBuckets,
  };
}
