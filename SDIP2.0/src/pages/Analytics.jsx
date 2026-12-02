// @ts-nocheck
import React, { useState, useEffect, useCallback } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { BarChart3, Filter } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import { LoadingState, EmptyState, ErrorState } from "@/components/sdip/States";
import { apiRequest } from "@/api/apiClient";

function unwrap(json) {
  if (json && typeof json === "object" && "data" in json) return json.data;
  return json;
}

// Truncate long names for the Y-Axis so they don't overlap
const formatYAxis = (tickItem) => {
  if (typeof tickItem !== "string") return tickItem;
  return tickItem.length > 28 ? `${tickItem.substring(0, 28)}...` : tickItem;
};

// Shorten dates for the X-Axis
const formatDate = (tickItem) => {
  if (typeof tickItem !== "string") return tickItem;
  // Assuming format YYYY-MM-DD, return MM-DD
  return tickItem.length > 5 ? tickItem.substring(5) : tickItem;
};

const REPORT_TREND_COLORS = {
  VV_MAINTENANCE: "#e11d48",
  INACTIVE_CAMERAS: "#059669",
  CONFIGURATION_ERRORS: "#d97706",
};

function ReportPeriodChart({ series }) {
  const color = REPORT_TREND_COLORS[series.reportType] || "#6366f1";
  const chartPoints = [...(series.points || [])].sort((a, b) =>
    a.period.localeCompare(b.period),
  );

  return (
    <article className="rounded-xl border border-border bg-card p-5">
      <h3 className="text-sm font-semibold text-foreground">{series.title}</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{series.measure} per period</p>
      {series.warnings?.map((warning) => (
        <p key={warning} role="alert" className="mt-2 text-xs text-destructive">
          Trend unavailable: {warning}
        </p>
      ))}
      {chartPoints.length > 0 ? (
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={chartPoints} margin={{ top: 12, right: 12, bottom: 4, left: -12 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
            />
            <YAxis
              tick={{ fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
              width={42}
            />
            <Tooltip
              labelFormatter={(label) => label}
              formatter={(value) => [
                value === null || value === undefined
                  ? "No report"
                  : Number(value).toLocaleString("en-ZA"),
                series.measure,
              ]}
            />
            <Line
              type="monotone"
              dataKey="value"
              name={series.measure}
              stroke={color}
              strokeWidth={2}
              dot={{ r: 3 }}
              activeDot={{ r: 5 }}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <p className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
          No processed report history is available yet.
        </p>
      )}
    </article>
  );
}

export default function Analytics() {
  const [filters, setFilters] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [trendPeriod, setTrendPeriod] = useState("monthly");

  // Fetch datasets for filter
  const [datasets, setDatasets] = useState([]);
  useEffect(() => {
    apiRequest("/api/datasets")
      .then((json) => {
        const list = unwrap(json) || [];
        setDatasets(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
  }, []);

  // Fetch dashboard data
  const load = useCallback(async (filterValues = filters, selectedPeriod = trendPeriod) => {
    setLoading(true);
    setError(null);
    try {
      const apiFilters = {
        trendPeriod: selectedPeriod,
        ...(filterValues.datasetId ? { datasetIds: [filterValues.datasetId] } : {}),
      };
      const json = await apiRequest("/api/dashboard", {
        method: "POST",
        body: JSON.stringify(apiFilters),
      });
      setData(unwrap(json) || null);
    } catch (err) {
      setError(err?.message || "Failed to load dashboard data");
    } finally {
      setLoading(false);
    }
  }, [filters, trendPeriod]);

  useEffect(() => {
    load(filters, trendPeriod);
  }, [load]);

  if (loading && !data) return <LoadingState label="Loading analytics…" />;
  if (error && !data) return <ErrorState description={error} onRetry={load} />;

  const trend = Array.isArray(data?.trend) ? data.trend : [];
  const breakdowns = Array.isArray(data?.dynamicBreakdowns) ? data.dynamicBreakdowns : [];
  const reportTrends = Array.isArray(data?.reportTrends) ? data.reportTrends : [];
  const reportPeriodMap = new Map();
  for (const series of reportTrends) {
    for (const point of series.points || []) {
      const periodRow = reportPeriodMap.get(point.period) || {
        period: point.period,
        label: point.label,
      };
      periodRow[series.reportType] = point;
      reportPeriodMap.set(point.period, periodRow);
    }
  }
  const reportPeriodRows = [...reportPeriodMap.values()].sort((a, b) =>
    b.period.localeCompare(a.period),
  );
  const isEmpty = trend.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Drill into report-by-report history, record-level activity, and category/site breakdowns"
      />

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Filter className="h-4 w-4" /> Filters
        </div>
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Dataset</label>
            <select
              value={filters.datasetId || ""}
              onChange={(e) => setFilters((f) => ({ ...f, datasetId: e.target.value || undefined }))}
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="">All datasets</option>
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>{d.name || d.id}</option>
              ))}
            </select>
          </div>
          <button onClick={() => load(filters, trendPeriod)} className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">
            Apply
          </button>
        </div>
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Report history by period</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Exact counts and changes from the same report trend data summarized on the dashboard.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          Interval
          <select
            value={trendPeriod}
            onChange={(event) => {
              const nextPeriod = event.target.value;
              setTrendPeriod(nextPeriod);
              load(filters, nextPeriod);
            }}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          {reportTrends.map((series) => (
            <ReportPeriodChart key={series.reportType} series={series} />
          ))}
        </div>
        {reportPeriodRows.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Period</th>
                  {reportTrends.map((series) => (
                    <th key={series.reportType} className="px-4 py-3 font-medium">
                      {series.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reportPeriodRows.map((row) => (
                  <tr key={row.period}>
                    <td className="px-4 py-3 font-medium text-foreground">{row.label}</td>
                    {reportTrends.map((series) => {
                      const point = row[series.reportType];
                      return (
                        <td key={series.reportType} className="px-4 py-3 text-foreground">
                          {point?.value === null || point?.value === undefined
                            ? "No report"
                            : Number(point.value).toLocaleString("en-ZA")}
                          {point?.change !== null && point?.change !== undefined && (
                            <span className="ml-2 text-xs text-muted-foreground">
                              ({point.change > 0 ? "+" : ""}
                              {Number(point.change).toLocaleString("en-ZA")})
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            Processed source files for these reports will appear here when available.
          </p>
        )}
      </section>

      {isEmpty ? (
        <EmptyState icon={BarChart3} title="No data to analyze" description="Apply different filters or upload data to this dataset." />
      ) : (
        <>
          {/* Main Trend Chart */}
          <div className="rounded-xl border border-border bg-card p-5">
            <h3 className="mb-4 text-sm font-semibold text-foreground">Records Over Time</h3>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={trend} margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11 }}
                  minTickGap={30}
                  tickFormatter={formatDate}
                />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="records" stroke="#6366f1" strokeWidth={2} name="Records" />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Dynamic Top 10 Breakdowns */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {breakdowns.map((b) => (
              <div key={b.id} className="rounded-xl border border-border bg-card p-5">
                <h3 className="mb-4 text-sm font-semibold text-foreground">{b.title}</h3>
                <ResponsiveContainer width="100%" height={320}>
                  <BarChart
                    data={b.data}
                    layout="vertical"
                    margin={{ top: 10, right: 20, bottom: 10, left: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    {/* Widen the Y-Axis and apply the formatter */}
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={200}
                      tick={{ fontSize: 11 }}
                      tickFormatter={formatYAxis}
                    />
                    <Tooltip
                      contentStyle={{ borderRadius: 8, fontSize: 12 }}
                      // Ensure tooltip shows the full name
                      formatter={(value, name, props) => [value, props.payload.name]}
                    />
                    <Bar dataKey="value" fill="#ec4899" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}