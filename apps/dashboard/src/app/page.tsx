"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { findWorseningService, type UsageRow } from "@service-usage/usage-data";
import { Activity, ArrowUpRight, CalendarDays, CircleCheck, CircleDollarSign, Search, TriangleAlert, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type ApiResponse = {
  rows: UsageRow[];
  services: string[];
  sourceDateRange: { from: string; to: string };
  dataQuality: {
    sourceRows: number;
    exactDuplicatesRemoved: number;
    serviceNamesNormalized: number;
    missingP95Rows: number;
    negativeCostRows: number;
    normalizedRows: number;
    missingServiceDays: number;
  };
};

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const compactFormat = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const moneyFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const EMPTY_ROWS: UsageRow[] = [];
const serviceNames: Record<string, string> = {
  "auth-api": "Auth API", ledger: "Ledger", "media-resize": "Media Resize", notifications: "Notifications",
  "payments-api": "Payments API", reports: "Reports", search: "Search", "web-gateway": "Web Gateway",
};

function titleForService(service: string) { return serviceNames[service] ?? service; }
function dateLabel(date: string, options?: Intl.DateTimeFormatOptions) {
  return date ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...options }).format(new Date(`${date}T00:00:00Z`)) : "—";
}

function makeChart(rows: UsageRow[]) {
  const byDate = new Map<string, { requests: number; errors: number }>();
  for (const row of rows) {
    const current = byDate.get(row.date) ?? { requests: 0, errors: 0 };
    current.requests += row.requests;
    current.errors += row.errors;
    byDate.set(row.date, current);
  }
  return [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({
    ...value, date, errorRate: value.requests ? value.errors / value.requests : 0,
  }));
}

function TrendChart({ rows }: { rows: UsageRow[] }) {
  const chart = makeChart(rows);
  const width = 760; const height = 222; const left = 48; const right = 39; const top = 16; const bottom = 34;
  const innerWidth = width - left - right; const innerHeight = height - top - bottom;
  const maxRequests = Math.max(1, ...chart.map((day) => day.requests));
  const maxErrorRate = Math.max(0.01, ...chart.map((day) => day.errorRate)) * 1.18;
  const slotWidth = chart.length ? innerWidth / chart.length : innerWidth;
  const barWidth = Math.max(3, Math.min(18, slotWidth * 0.54));
  const linePoints = chart.map((day, index) => {
    const x = left + slotWidth * index + slotWidth / 2;
    const y = top + innerHeight - (day.errorRate / maxErrorRate) * innerHeight;
    return `${x},${y}`;
  }).join(" ");
  const labelIndexes = chart.length <= 8 ? chart.map((_, index) => index) : [0, Math.round((chart.length - 1) / 2), chart.length - 1];

  return (
    <div className="chart-wrap">
      <div className="chart-legend"><span><i className="legend-dot requests-dot" />Requests</span><span><i className="legend-dot errors-dot" />Error rate</span></div>
      {chart.length ? (
        <svg className="trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily requests and error rate">
          {[0, 0.5, 1].map((fraction) => {
            const y = top + innerHeight * fraction;
            return <g key={fraction}><line x1={left} x2={width - right} y1={y} y2={y} className="chart-grid" /><text x={left - 9} y={y + 4} textAnchor="end" className="chart-axis-label">{compactFormat.format(maxRequests * (1 - fraction))}</text></g>;
          })}
          <text x={width - right + 8} y={top + 4} className="chart-axis-label">{percentFormat.format(maxErrorRate)}</text>
          <text x={width - right + 8} y={top + innerHeight} className="chart-axis-label">0%</text>
          {chart.map((day, index) => {
            const barHeight = (day.requests / maxRequests) * innerHeight;
            const x = left + slotWidth * index + (slotWidth - barWidth) / 2;
            const y = top + innerHeight - barHeight;
            return <rect key={day.date} x={x} y={y} width={barWidth} height={barHeight} rx={Math.min(5, barWidth / 2)} className="chart-bar"><title>{`${dateLabel(day.date, { year: "numeric" })}: ${numberFormat.format(day.requests)} requests, ${percentFormat.format(day.errorRate)} errors`}</title></rect>;
          })}
          {chart.length > 1 && <polyline points={linePoints} className="chart-error-line" />}
          {labelIndexes.map((index) => <text key={chart[index].date} x={left + slotWidth * index + slotWidth / 2} y={height - 8} textAnchor={index === 0 ? "start" : index === chart.length - 1 ? "end" : "middle"} className="chart-axis-label">{dateLabel(chart[index].date, { year: chart[index].date.slice(0, 4) !== chart.at(-1)?.date.slice(0, 4) ? "numeric" : undefined })}</text>)}
        </svg>
      ) : <div className="empty-chart">No daily usage matches these filters.</div>}
    </div>
  );
}

function MetricCard({ label, value, detail, icon, tone }: { label: string; value: string; detail: string; icon: ReactNode; tone: string }) {
  return <Card className="metric-card"><div className={`metric-icon ${tone}`} aria-hidden="true">{icon}</div><p className="metric-label">{label}</p><p className="metric-value">{value}</p><p className="metric-detail">{detail}</p></Card>;
}

export default function Dashboard() {
  const [payload, setPayload] = useState<ApiResponse | null>(null);
  const [service, setService] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams();
      if (service !== "all") params.set("service", service);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (query.trim()) params.set("q", query.trim());
      setLoading(true); setError("");
      try {
        const response = await fetch(`/api/usage?${params}`, { signal: controller.signal });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error ?? "Could not load usage data.");
        }
        const nextPayload = await response.json() as ApiResponse;
        setPayload(nextPayload);
        if (!from && !to) { setFrom(nextPayload.sourceDateRange.from); setTo(nextPayload.sourceDateRange.to); }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load usage data.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, query ? 180 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [service, from, to, query, retryCount]);

  const rows = payload?.rows ?? EMPTY_ROWS;
  const overview = useMemo(() => {
    const requests = rows.reduce((sum, row) => sum + row.requests, 0);
    const errors = rows.reduce((sum, row) => sum + row.errors, 0);
    return { requests, errors, errorRate: requests ? errors / requests : 0, spend: rows.reduce((sum, row) => sum + row.cost_usd, 0) };
  }, [rows]);
  const trend = useMemo(() => findWorseningService(rows), [rows]);
  const serviceRows = useMemo(() => {
    const grouped = new Map<string, { requests: number; errors: number; spend: number; latency: number | null }>();
    for (const row of rows) {
      const value = grouped.get(row.service) ?? { requests: 0, errors: 0, spend: 0, latency: null };
      value.requests += row.requests; value.errors += row.errors; value.spend += row.cost_usd;
      if (row.p95_ms !== null) value.latency = value.latency === null ? row.p95_ms : Math.max(value.latency, row.p95_ms);
      grouped.set(row.service, value);
    }
    return [...grouped.entries()].map(([name, value]) => ({ ...value, name, errorRate: value.requests ? value.errors / value.requests : 0 })).sort((a, b) => b.errorRate - a.errorRate);
  }, [rows]);
  const maxErrorRate = Math.max(0.0001, ...serviceRows.map((row) => row.errorRate));
  const dataQuality = payload?.dataQuality;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" aria-label="Northstar operations home"><span className="brand-mark"><span /></span><span>northstar<span className="brand-sub">OPERATIONS</span></span></a>
        <div className="sidebar-section-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation"><a href="#overview" className="nav-link active"><span className="nav-icon">◫</span>Overview</a><a href="#services" className="nav-link"><span className="nav-icon">▦</span>Services<span className="nav-count">8</span></a></nav>
        <div className="sidebar-bottom"><div className="sidebar-status"><span className="status-dot" />All systems operational</div><div className="workspace-card"><div className="workspace-avatar">OP</div><div><strong>Operations</strong><span>Morning review</span></div><span className="more-dots">···</span></div></div>
      </aside>

      <main id="overview" className="main-content">
        <header className="topbar"><div className="breadcrumb"><span>Workspace</span><span className="crumb-separator">/</span><strong>Usage</strong></div><div className="topbar-right"><span className="data-live"><i /> DATA SNAPSHOT</span><span className="avatar">DV</span></div></header>
        <div className="page-content">
          <section className="page-heading"><div><p className="eyebrow">OPERATIONS OVERVIEW <span>·</span> 30 DAY WINDOW</p><h1>Service usage</h1><p className="page-subtitle">A clear read on traffic, reliability, and spend across your services.</p></div><div className="snapshot-date"><CalendarDays aria-hidden="true" className="calendar-icon" /><span>{from ? `${dateLabel(from, { year: "numeric" })} — ${dateLabel(to, { year: "numeric" })}` : "Loading date range"}</span></div></section>

          <section className="filter-bar" aria-label="Usage filters">
            <label className="filter-field service-filter"><span className="filter-label">SERVICE</span><select value={service} onChange={(event) => setService(event.target.value)}><option value="all">All services</option>{(payload?.services ?? []).map((item) => <option key={item} value={item}>{titleForService(item)}</option>)}</select></label>
            <div className="filter-divider" />
            <label className="filter-field date-filter"><span className="filter-label">FROM</span><Input className="date-input" aria-label="Start date" type="date" value={from} min={payload?.sourceDateRange.from} max={to || payload?.sourceDateRange.to} onChange={(event) => setFrom(event.target.value)} /></label>
            <label className="filter-field date-filter"><span className="filter-label">TO</span><Input className="date-input" aria-label="End date" type="date" value={to} min={from || payload?.sourceDateRange.from} max={payload?.sourceDateRange.to} onChange={(event) => setTo(event.target.value)} /></label>
            <label className="search-field"><Search aria-hidden="true" className="search-icon" /><Input className="search-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search service or region" aria-label="Search service or region" />{query && <Button className="clear-search" variant="ghost" size="icon" type="button" onClick={() => setQuery("")} aria-label="Clear search"><X /></Button>}</label>
          </section>

          {error && <div className="error-banner" role="alert"><span>{error}</span><Button variant="outline" size="sm" type="button" onClick={() => setRetryCount((value) => value + 1)}>Retry</Button></div>}

          <section className={`metric-grid ${loading && !payload ? "is-loading" : ""}`} aria-label="Usage summary">
            <MetricCard label="Total requests" value={compactFormat.format(overview.requests)} detail={`${numberFormat.format(overview.errors)} failed requests`} icon={<ArrowUpRight />} tone="blue" />
            <MetricCard label="Error rate" value={percentFormat.format(overview.errorRate)} detail={`${serviceRows.length} services in view`} icon={<Activity />} tone="rose" />
            <MetricCard label="Net spend" value={moneyFormat.format(overview.spend)} detail="Across selected services" icon={<CircleDollarSign />} tone="green" />
          </section>

          <section className="insight-card" aria-live="polite">
            <div className={`insight-icon ${trend ? "warning" : "healthy"}`}>{trend ? <TriangleAlert /> : <CircleCheck />}</div>
            <div className="insight-copy"><strong>{trend ? `${titleForService(trend.service)} is trending up` : "No service is trending worse"}</strong><p>{trend ? `Error rate rose ${trend.changePoints.toFixed(2)} percentage points, from ${percentFormat.format(trend.previousRate)} to ${percentFormat.format(trend.recentRate)} in the latest 7 days.` : rows.length && new Set(rows.map((row) => row.date)).size < 14 ? "Choose at least 14 days to compare the latest week with the week before." : "The latest 7 days have no higher service error rate than the preceding 7 days."}</p></div>
            {trend && <div className="insight-period"><span>RECENT VOLUME</span><strong>{compactFormat.format(trend.recentRequests)} req</strong></div>}<Badge variant="outline" className="insight-label">{trend ? "NEEDS A LOOK" : "LOOKING STEADY"}</Badge>
          </section>

          <div className="dashboard-grid">
            <Card className="panel traffic-panel"><div className="panel-heading"><div><h2>Traffic &amp; reliability</h2><p>Daily requests and error rate</p></div><span className="panel-period">{from && to ? `${dateLabel(from)} – ${dateLabel(to)}` : "Selected range"}</span></div><TrendChart rows={rows} /></Card>
            <Card className="panel service-panel" id="services"><div className="panel-heading"><div><h2>Service health</h2><p>Ranked by error rate</p></div><span className="service-total">{serviceRows.length} services</span></div>{serviceRows.length ? <div className="service-list">{serviceRows.slice(0, 5).map((item, index) => <div className="service-health-row" key={item.name}><span className={`service-rank ${index === 0 ? "rank-alert" : ""}`}>{String(index + 1).padStart(2, "0")}</span><div className="service-health-main"><div className="service-health-top"><strong>{titleForService(item.name)}</strong><span>{percentFormat.format(item.errorRate)}</span></div><div className="rate-track"><span className={`rate-fill ${index === 0 ? "alert-fill" : ""}`} style={{ width: `${Math.max(3, item.errorRate / maxErrorRate * 100)}%` }} /></div></div></div>)}</div> : <div className="empty-list">No services match these filters.</div>}</Card>
          </div>

          <Card className="panel table-panel"><div className="panel-heading table-heading"><div><h2>Service breakdown</h2><p>Compare volume, reliability, and cost for the selected window.</p></div><span className="table-note">Sorted by error rate <span>↓</span></span></div><div className="table-scroll"><table><thead><tr><th>SERVICE</th><th>REQUESTS</th><th>ERROR RATE</th><th>NET SPEND</th><th>PEAK P95</th></tr></thead><tbody>{serviceRows.map((item, index) => <tr key={item.name}><td><span className={`table-service-icon icon-${index % 4}`}>{titleForService(item.name).slice(0, 1)}</span><strong>{titleForService(item.name)}</strong></td><td>{numberFormat.format(item.requests)}</td><td><span className={`rate-pill ${item.errorRate > .02 ? "rate-high" : item.errorRate > .01 ? "rate-mid" : "rate-low"}`}><i />{percentFormat.format(item.errorRate)}</span></td><td>{moneyFormat.format(item.spend)}</td><td>{item.latency === null ? <span className="muted">No data</span> : `${numberFormat.format(item.latency)} ms`}</td></tr>)}{!serviceRows.length && <tr><td colSpan={5} className="empty-row">No service data matches these filters.</td></tr>}</tbody></table></div></Card>

          {dataQuality && <details className="data-notes"><summary><span className="note-icon">i</span>Data notes<span className="notes-summary">{dataQuality.sourceRows} source rows · {dataQuality.normalizedRows} daily service records</span></summary><div className="notes-content"><p>We removed {dataQuality.exactDuplicatesRemoved} exact duplicate, normalized {dataQuality.serviceNamesNormalized} service name, and combined duplicate service-day rows. One service-day is absent ({dataQuality.missingServiceDays}); it remains missing rather than being filled with zero. Missing p95 values ({dataQuality.missingP95Rows}) remain blank; combined p95 uses the highest available report. The negative cost row ({dataQuality.negativeCostRows}) is retained as a credit in net spend.</p></div></details>}
          <footer className="page-footer"><span>Service usage dashboard</span><span>Source data · Oct 1–30, 2026</span></footer>
        </div>
      </main>
    </div>
  );
}
