// @ts-nocheck
import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "@/api/apiClient";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertCircle, Building2, Database, Layers, MapPin, RefreshCw } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import ReportTrendOverview from "@/components/sdip/ReportTrendOverview";
import { ErrorState, LoadingState } from "@/components/sdip/States";

const EMPTY_DATA = {
  reportTrends: [],
  kpis: {},
  trend: [],
  statusBreakdown: [],
  dynamicBreakdowns: [],
};

const CHART_COLORS = ["#e11d48", "#6366f1", "#0891b2", "#059669", "#d97706", "#7c3aed"];

function unwrap(response) {
  if (response && typeof response === "object" && "data" in response) {
    return response.data;
  }
  return response;
}

function formatNumber(value) {
  if (value === null || value === undefined) return "—";
  return Number(value).toLocaleString("en-ZA");
}

function SummaryCard({ label, value, icon: Icon, hint, color }) {
  return (
    <article className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-start justify-between">
        <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </div>
        <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${color}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-3 font-display text-2xl font-semibold tracking-tight text-foreground">
        {formatNumber(value)}
      </div>
      <div className="mt-1 truncate text-[11px] text-muted-foreground">{hint}</div>
    </article>
  );
}

function DashboardChartCard({ title, children, className = "" }) {
  return (
    <section className={`rounded-xl border border-border bg-card p-5 ${className}`}>
      <h2 className="mb-4 text-sm font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [datasets, setDatasets] = useState([]);
  const [datasetId, setDatasetId] = useState("");
  const [trendPeriod, setTrendPeriod] = useState("monthly");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters = { trendPeriod };
      if (datasetId) filters.datasetIds = [datasetId];
      const response = await apiRequest("/api/dashboard", {
        method: "POST",
        body: JSON.stringify(filters),
      });
      setData(unwrap(response) || EMPTY_DATA);
    } catch (requestError) {
      setError(
        requestError?.data?.error ||
          requestError?.message ||
          "Failed to load dashboard summary",
      );
    } finally {
      setLoading(false);
    }
  }, [datasetId, trendPeriod]);

  useEffect(() => {
    let active = true;
    apiRequest("/api/datasets")
      .then((response) => {
        if (!active) return;
        const list = unwrap(response) || [];
        setDatasets(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (active) setDatasets([]);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) return <LoadingState label="Loading dashboard summary…" />;
  if (error && !data) return <ErrorState description={error} onRetry={load} />;

  const dashboardData = data || EMPTY_DATA;
  const kpis = dashboardData.kpis || {};
  const recordTrend = Array.isArray(dashboardData.trend) ? dashboardData.trend : [];
  const statusBreakdown = Array.isArray(dashboardData.statusBreakdown)
    ? dashboardData.statusBreakdown
    : [];
  const dynamicBreakdowns = Array.isArray(dashboardData.dynamicBreakdowns)
    ? dashboardData.dynamicBreakdowns
    : [];
  const summaryBreakdowns = dynamicBreakdowns
    .filter((breakdown) => ["Error Type", "Report", "Site_Name"].includes(breakdown.dimension))
    .map((breakdown) => ({ ...breakdown, data: breakdown.data.slice(0, 5) }));
  const scopedDatasetName =
    datasets.find((dataset) => dataset.id === datasetId)?.name || "All datasets";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operational Dashboard"
        description={`At-a-glance report health · ${scopedDatasetName}`}
        actions={
          <>
            <select
              aria-label="Dataset"
              value={datasetId}
              onChange={(event) => setDatasetId(event.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">All datasets</option>
              {datasets.map((dataset) => (
                <option key={dataset.id} value={dataset.id}>
                  {dataset.name || dataset.dataset_name || dataset.id}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </>
        }
      />

      {error && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Dashboard refresh failed: {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryCard
          label="Total Records"
          value={kpis.total_records}
          icon={Database}
          hint="Current dataset scope"
          color="bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400"
        />
        <SummaryCard
          label="Open Errors"
          value={kpis.in_error_count}
          icon={AlertCircle}
          hint="Records still in error status"
          color="bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400"
        />
        <SummaryCard
          label="Categories"
          value={kpis.distinct_categories}
          icon={Layers}
          hint="Observed error categories"
          color="bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-400"
        />
        <SummaryCard
          label="Sites"
          value={kpis.distinct_sites}
          icon={MapPin}
          hint="Distinct sites observed"
          color="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"
        />
        <SummaryCard
          label="Owners"
          value={kpis.distinct_owners}
          icon={Building2}
          hint="Distinct owners observed"
          color="bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400"
        />
      </div>

      <ReportTrendOverview
        series={dashboardData.reportTrends || []}
        period={trendPeriod}
        onPeriodChange={setTrendPeriod}
      />

      <section className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-foreground">Operational snapshot</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Current record activity and the leading status, site, and error categories.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <DashboardChartCard
            title="Records over time"
            className={statusBreakdown.length > 0 ? "lg:col-span-2" : "lg:col-span-3"}
          >
            {recordTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <AreaChart data={recordTrend} margin={{ left: -16, right: 8, top: 8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashboard-records" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#e11d48" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#e11d48" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={35}
                  />
                  <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={42} />
                  <Tooltip formatter={(value) => [formatNumber(value), "Records"]} />
                  <Area
                    type="monotone"
                    dataKey="records"
                    stroke="#e11d48"
                    strokeWidth={2}
                    fill="url(#dashboard-records)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <p className="flex h-[250px] items-center justify-center text-sm text-muted-foreground">
                No record activity is available for this dataset.
              </p>
            )}
          </DashboardChartCard>

          {statusBreakdown.length > 0 && (
            <DashboardChartCard title="Status distribution">
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie
                    data={statusBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {statusBreakdown.map((status, index) => (
                      <Cell key={`${status.name}-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => [formatNumber(value), "Records"]} />
                  <Legend verticalAlign="bottom" iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 10 }} />
                </PieChart>
              </ResponsiveContainer>
            </DashboardChartCard>
          )}
        </div>

        {summaryBreakdowns.length > 0 && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {summaryBreakdowns.map((breakdown, index) => (
              <DashboardChartCard key={breakdown.id} title={breakdown.title}>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart
                    data={breakdown.data}
                    layout="vertical"
                    margin={{ left: 8, right: 20, top: 4, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                    <XAxis type="number" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={145}
                      tick={{ fontSize: 10 }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(value) => value.length > 20 ? `${value.slice(0, 20)}…` : value}
                    />
                    <Tooltip formatter={(value) => [formatNumber(value), "Records"]} />
                    <Bar
                      dataKey="value"
                      name="Records"
                      fill={CHART_COLORS[(index + 2) % CHART_COLORS.length]}
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </DashboardChartCard>
            ))}
          </div>
        )}
      </section>

      <div className="flex justify-end">
        <Link
          to="/analytics"
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Explore detailed analytics
        </Link>
      </div>
    </div>
  );
}
