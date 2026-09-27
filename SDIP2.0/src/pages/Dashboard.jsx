// @ts-nocheck

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { apiRequest } from "@/api/apiClient";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";

import {
  Database,
  Layers,
  MapPin,
  Activity,
  Filter,
  RefreshCw,
  TrendingUp,
} from "lucide-react";

import PageHeader from "@/components/sdip/PageHeader";
import FilterBar from "@/components/sdip/FilterBar";
import { LoadingState, EmptyState, ErrorState } from "@/components/sdip/States";

// ---------------------------------------------------------------------------
// Palette
//
// A desaturated, coherent palette. Primary red for the "hero" chart, muted
// blue/violet for secondary, and a neutral gray for overflow.
// ---------------------------------------------------------------------------
const PALETTE = {
  primary: "#e11d48",
  primarySoft: "rgba(225, 29, 72, 0.12)",
  secondary: "#6366f1",
  secondarySoft: "rgba(99, 102, 241, 0.12)",
  emerald: "#059669",
  amber: "#d97706",
  violet: "#7c3aed",
  cyan: "#0891b2",
};

const DONUT_COLORS = [
  "#e11d48",
  "#6366f1",
  "#0891b2",
  "#059669",
  "#d97706",
  "#7c3aed",
  "#db2777",
  "#14b8a6",
  "#a1a1aa",
];

function formatNumber(n) {
  if (n === null || n === undefined) return "—";
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return Number(n).toLocaleString();
}

// ---------------------------------------------------------------------------
// KPI card
// ---------------------------------------------------------------------------

function KpiCard({ label, value, icon: Icon, hint, accent = "primary" }) {
  const accentMap = {
    primary: { bg: "bg-rose-50 dark:bg-rose-500/10", fg: "text-rose-600 dark:text-rose-400" },
    violet: { bg: "bg-violet-50 dark:bg-violet-500/10", fg: "text-violet-600 dark:text-violet-400" },
    emerald: { bg: "bg-emerald-50 dark:bg-emerald-500/10", fg: "text-emerald-600 dark:text-emerald-400" },
    amber: { bg: "bg-amber-50 dark:bg-amber-500/10", fg: "text-amber-600 dark:text-amber-400" },
  };
  const { bg, fg } = accentMap[accent] || accentMap.primary;

  return (
    <div className="rounded-xl border border-border bg-card p-5 transition-shadow hover:shadow-sm">
      <div className="flex items-start justify-between">
        <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </div>
        <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${bg}`}>
          <Icon className={`h-4 w-4 ${fg}`} />
        </div>
      </div>
      <div className="mt-3 font-display text-2xl font-semibold tracking-tight text-foreground">
        {value}
      </div>
      {hint && (
        <div className="mt-1 truncate text-[11px] text-muted-foreground">
          {hint}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Card wrapper
// ---------------------------------------------------------------------------

function Card({ title, subtitle, right, children, className = "" }) {
  return (
    <div
      className={`flex flex-col rounded-xl border border-border bg-card p-5 ${className}`}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
        {right}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Custom donut center label
// ---------------------------------------------------------------------------

function DonutCenterLabel({ viewBox, total }) {
  if (!viewBox) return null;
  const cx = viewBox.cx;
  const cy = viewBox.cy;
  return (
    <g>
      <text
        x={cx}
        y={cy - 4}
        textAnchor="middle"
        dominantBaseline="middle"
        style={{ fontSize: 22, fontWeight: 600, fill: "hsl(var(--foreground))" }}
      >
        {formatNumber(total)}
      </text>
      <text
        x={cx}
        y={cy + 18}
        textAnchor="middle"
        dominantBaseline="middle"
        style={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
      >
        records
      </text>
    </g>
  );
}

// ---------------------------------------------------------------------------
// Custom tooltip
// ---------------------------------------------------------------------------

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 shadow-md">
      {label && (
        <div className="mb-1 text-[11px] font-medium text-foreground">
          {label}
        </div>
      )}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ backgroundColor: p.color || p.fill }}
          />
          <span className="text-muted-foreground">{p.name}:</span>
          <span className="font-medium text-foreground">
            {formatNumber(p.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Filter helpers
// ---------------------------------------------------------------------------

function buildApiFilters(values, datasetId) {
  const apiFilters = {};
  if (datasetId) apiFilters.datasetIds = [datasetId];
  if (values.year) apiFilters.years = [Number(values.year)];
  if (values.month) apiFilters.months = [Number(values.month)];
  if (values.team) apiFilters.teams = [values.team];
  if (values.department) apiFilters.departments = [values.department];
  if (values.region) apiFilters.regions = [values.region];
  if (values.status) apiFilters.statuses = [values.status];
  if (values.agent) apiFilters.agents = [values.agent];
  return apiFilters;
}

function normalizeChartData(data) {
  return {
    ...data,
    trend: (data?.trend || [])
      .filter((item) => item.date)
      .map((item) => ({
        ...item,
        month: item.month || item.date || "—",
      })),
    statusBreakdown: (data?.statusBreakdown || []).map((item) => ({
      ...item,
      status: item.status || item.name || "Unknown",
      count: item.count ?? item.value ?? 0,
    })),
    teamBreakdown: (data?.teamBreakdown || []).map((item) => ({
      ...item,
      team: item.team || item.name || "Unknown",
    })),
    regionBreakdown: (data?.regionBreakdown || []).map((item) => ({
      ...item,
      region: item.region || item.name || "Unknown",
    })),
    categoryBreakdown: (data?.categoryBreakdown || []).map((item) => ({
      ...item,
      category: item.category || item.name || "Unknown",
    })),
  };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({});
  const [datasets, setDatasets] = useState([]);
  const [datasetId, setDatasetId] = useState("");
  const [mountFilters, setMountFilters] = useState(false);

  // Load datasets once
  useEffect(() => {
    apiRequest("/api/datasets")
      .then((res) => {
        const list = res?.data ?? res ?? [];
        setDatasets(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
  }, []);

  const load = useCallback(
    async (filterValues = filters, scopedDatasetId = datasetId) => {
      setLoading(true);
      setError(null);
      try {
        const apiFilters = buildApiFilters(filterValues, scopedDatasetId);
        const res = await apiRequest("/api/dashboard", {
          method: "POST",
          body: JSON.stringify(apiFilters),
        });
        setData(normalizeChartData(res.data));
      } catch (err) {
        setError(err?.message || "Failed to load dashboard data");
      } finally {
        setLoading(false);
      }
    },
    [filters, datasetId],
  );

  useEffect(() => {
    load(filters, datasetId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasetId]);

  const filterDefs = useMemo(() => {
    if (!data?.filters) return [];
    const f = data.filters;
    const defs = [];
    if (f.years?.length) defs.push({ key: "year", label: "Year", options: f.years });
    if (f.months?.length) defs.push({ key: "month", label: "Month", options: f.months });
    if (f.teams?.length) defs.push({ key: "team", label: "Team", options: f.teams });
    if (f.departments?.length)
      defs.push({ key: "department", label: "Department", options: f.departments });
    if (f.regions?.length) defs.push({ key: "region", label: "Region", options: f.regions });
    if (f.statuses?.length) defs.push({ key: "status", label: "Status", options: f.statuses });
    if (f.agents?.length) defs.push({ key: "agent", label: "Agent", options: f.agents });
    return defs;
  }, [data]);

  const handleFilterChange = (key, value) => {
    setFilters((current) => {
      const next = { ...current };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  };

  const resetFilters = () => {
    setFilters({});
    load({}, datasetId);
  };

  if (loading && !data) {
    return <LoadingState label="Aggregating dashboard metrics…" />;
  }

  if (error && !data) {
    return (
      <ErrorState description={error} onRetry={() => load(filters, datasetId)} />
    );
  }

  const k = data?.kpis || {};
  const isEmpty = (data?.trend || []).length === 0;
  const scopedDatasetName =
    datasets.find((d) => d.id === datasetId)?.name || "All datasets";

  const donutTotal = (data?.statusBreakdown || []).reduce(
    (s, r) => s + (r.value || 0),
    0,
  );

  const topCategories = (data?.categoryBreakdown || []).slice(0, 12);
  const topSites = (data?.regionBreakdown || []).slice(0, 12);

  return (
    <div className="space-y-6">
      {/* Header ------------------------------------------------------------ */}
      <PageHeader
        title="Operational Dashboard"
        description={`Centralized view · ${scopedDatasetName}`}
        actions={
          <>
          <button onClick={() => {setMountFilters(!mountFilters)}} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent">
            Filters
          </button>
            <select
              value={datasetId}
              onChange={(e) => setDatasetId(e.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">All datasets</option>
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name || d.dataset_name || d.id}
                </option>
              ))}
            </select>
            {/* <button
              onClick={() => load(filters, datasetId)}
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent"
            >
              <RefreshCw className="h-4 w-4" />
              Refresh
            </button> */}
          </>
        }
      />

      {/* Filters ----------------------------------------------------------- */}
      {mountFilters && filterDefs.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <Filter className="h-3.5 w-3.5" />
            Filters
          </div>
          <FilterBar
            filters={filterDefs}
            values={filters}
            onChange={handleFilterChange}
            onReset={resetFilters}
          />
          <button
            onClick={() => load(filters, datasetId)}
            className="mt-3 rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Apply
          </button>
        </div>
      )}

      {/* KPIs -------------------------------------------------------------- */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Records"
          value={formatNumber(k.total_records)}
          icon={Database}
          accent="primary"
          hint={scopedDatasetName}
        />
        <KpiCard
          label="Categories"
          value={formatNumber(k.distinct_categories)}
          icon={Layers}
          accent="violet"
          hint="Distinct operational categories"
        />
        <KpiCard
          label="Sites"
          value={formatNumber(k.distinct_regions)}
          icon={MapPin}
          accent="emerald"
          hint="Distinct sites observed"
        />
        <KpiCard
          label="Statuses"
          value={formatNumber(k.distinct_statuses)}
          icon={Activity}
          accent="amber"
          hint="Distinct status values"
        />
      </div>

      {/* Content ----------------------------------------------------------- */}
      {isEmpty ? (
        <EmptyState
          icon={Database}
          title="No data for this scope"
          description="Upload a file to this dataset or select a different dataset to see its metrics."
        />
      ) : (
        <>
          {/* Row 1: trend + donut ---------------------------------------- */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card
              title="Records Over Time"
              subtitle="Daily record count"
              className="lg:col-span-2"
              right={
                <div className="flex items-center gap-1 rounded-md bg-muted/50 px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  <TrendingUp className="h-3 w-3" />
                  {data.trend.length} points
                </div>
              }
            >
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart
                  data={data.trend}
                  margin={{ left: -16, right: 8, top: 8, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="recGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={PALETTE.primary} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={PALETTE.primary} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="hsl(var(--border))"
                    strokeOpacity={0.6}
                  />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    tickLine={false}
                    axisLine={false}
                    interval="preserveStartEnd"
                    minTickGap={40}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    tickLine={false}
                    axisLine={false}
                    width={45}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ stroke: "hsl(var(--border))" }} />
                  <Area
                    type="monotone"
                    dataKey="records"
                    stroke={PALETTE.primary}
                    strokeWidth={2}
                    fill="url(#recGrad)"
                    name="Records"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </Card>

            <Card title="Status Distribution" subtitle={`${data.statusBreakdown.length} statuses`}>
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={data.statusBreakdown}
                    dataKey="count"
                    nameKey="status"
                    cx="50%"
                    cy="50%"
                    innerRadius={65}
                    outerRadius={95}
                    paddingAngle={3}
                    stroke="none"
                  >
                    <DonutCenterLabel viewBox={{ cx: 0, cy: 0 }} total={0} />
                    {data.statusBreakdown.map((_, i) => (
                      <Cell
                        key={i}
                        fill={DONUT_COLORS[i % DONUT_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                  <Legend
                    verticalAlign="bottom"
                    iconType="circle"
                    iconSize={8}
                    wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                  />
                  <text
                    x="50%"
                    y="47%"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    style={{ fontSize: 24, fontWeight: 600, fill: "hsl(var(--foreground))" }}
                  >
                    {formatNumber(donutTotal)}
                  </text>
                  <text
                    x="50%"
                    y="55%"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    style={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  >
                    records
                  </text>
                </PieChart>
              </ResponsiveContainer>
            </Card>
          </div>

          {/* Row 2: sites + categories ----------------------------------- */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card
              title="Top Sites"
              subtitle={`Showing ${topSites.length} of ${data.regionBreakdown.length}`}
            >
              <ResponsiveContainer width="100%" height={340}>
                <BarChart
                  data={topSites}
                  layout="vertical"
                  margin={{ left: 8, right: 24, top: 4, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    horizontal={false}
                    stroke="hsl(var(--border))"
                    strokeOpacity={0.6}
                  />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="region"
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    tickLine={false}
                    axisLine={false}
                    width={160}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--accent))", opacity: 0.4 }} />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]} fill={PALETTE.emerald} name="Records" />
                </BarChart>
              </ResponsiveContainer>
            </Card>

            <Card
              title="Top Categories"
              subtitle={`Showing ${topCategories.length} of ${data.categoryBreakdown.length}`}
            >
              <ResponsiveContainer width="100%" height={340}>
                <BarChart
                  data={topCategories}
                  layout="vertical"
                  margin={{ left: 8, right: 24, top: 4, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    horizontal={false}
                    stroke="hsl(var(--border))"
                    strokeOpacity={0.6}
                  />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="category"
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    tickLine={false}
                    axisLine={false}
                    width={200}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--accent))", opacity: 0.4 }} />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]} fill={PALETTE.primary} name="Records" />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}