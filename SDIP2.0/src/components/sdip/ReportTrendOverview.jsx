import React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownRight, ArrowUpRight, TrendingUp } from "lucide-react";

const COLORS = ["#e11d48", "#059669", "#d97706"];

function formatNumber(value) {
  if (value === null || value === undefined) return "—";
  return Number(value).toLocaleString("en-ZA");
}

function TrendCard({ series, color }) {
  const hasComparison = series.change !== null && series.change !== undefined;
  const ChangeIcon =
    series.direction === "UP"
      ? ArrowUpRight
      : series.direction === "DOWN"
        ? ArrowDownRight
        : TrendingUp;
  const changeColor =
    series.direction === "UP"
      ? "text-amber-600 dark:text-amber-400"
      : series.direction === "DOWN"
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-muted-foreground";
  const changeText = hasComparison
    ? `${series.change > 0 ? "+" : ""}${formatNumber(series.change)}${
        series.changePercent === null
          ? ""
          : ` (${series.changePercent > 0 ? "+" : ""}${series.changePercent.toFixed(1)}%)`
      } vs previous period`
    : "No previous period available";

  return (
    <article className="flex flex-col rounded-xl border border-border bg-card p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{series.title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{series.measure}</p>
        </div>
        <div className={`flex items-center gap-1 text-right text-xs font-medium ${changeColor}`}>
          <ChangeIcon className="h-4 w-4 shrink-0" />
          <span>{changeText}</span>
        </div>
      </div>
      {series.warnings?.map((warning) => (
        <p key={warning} role="alert" className="mb-3 text-xs text-destructive">
          Trend unavailable: {warning}
        </p>
      ))}
      {series.points.length > 0 ? (
        <>
          <div className="mb-1 flex items-baseline gap-2">
            <span className="font-display text-2xl font-semibold tracking-tight text-foreground">
              {formatNumber(series.latestValue)}
            </span>
            <span className="text-xs text-muted-foreground">
              {series.latestPeriod || "No reporting period"}
            </span>
          </div>
          <ResponsiveContainer width="100%" height={180}>
            <AreaChart data={series.points} margin={{ left: -20, right: 4, top: 8, bottom: 0 }}>
              <defs>
                <linearGradient id={`report-${series.reportType}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={color} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="hsl(var(--border))"
                strokeOpacity={0.6}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={42} />
              <Tooltip
                formatter={(value) => [formatNumber(value), series.measure]}
                labelFormatter={(label) => label}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={color}
                strokeWidth={2}
                fill={`url(#report-${series.reportType})`}
                name={series.measure}
                connectNulls={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </>
      ) : (
        <div className="flex h-[180px] items-center justify-center text-center text-sm text-muted-foreground">
          No processed source files are available for this report yet.
        </div>
      )}
    </article>
  );
}

export default function ReportTrendOverview({
  series = [],
  period = "monthly",
  onPeriodChange,
}) {
  return (
    <section aria-labelledby="report-trends-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="report-trends-heading" className="text-base font-semibold text-foreground">
            Report trends
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Latest uploaded source file per dataset and period, analyzed with the same rules as Reports. Missing periods remain blank.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          Interval
          <select
            value={period}
            onChange={(event) => onPeriodChange(event.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {series.map((item, index) => (
          <TrendCard key={item.reportType} series={item} color={COLORS[index % COLORS.length]} />
        ))}
      </div>
    </section>
  );
}
