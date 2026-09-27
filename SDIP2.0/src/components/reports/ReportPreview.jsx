// @ts-nocheck
import React, { useState } from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, Legend
} from "recharts";
import SecutelLogo from "@/components/sdip/SecutelLogo";

const C1 = "hsl(var(--chart-1))";
const C2 = "hsl(var(--chart-2))";
const C3 = "hsl(var(--chart-3))";
const EXTRA = ["#a1a1aa", "#71717a", "#f59e0b", "#0ea5e9", "#84cc16", "#a855f7", "#14b8a6"];

const nf = new Intl.NumberFormat("en-ZA");
const fmt = (v) => {
  if (v === null || v === undefined || v === "") return "—";
  return typeof v === "number" ? nf.format(v) : v;
};

// ---------------------------------------------------------------------------
// Period formatting
//
// Server values may arrive as full ISO timestamps ("2025-11-25T08:20:23Z")
// or short dates ("2025-11-25"). We normalise to a compact human label.
// ---------------------------------------------------------------------------

function formatPeriodDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-ZA", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatPeriodRange(start, end) {
  const s = formatPeriodDate(start);
  const e = formatPeriodDate(end);

  if (!s && !e) return "All Time";
  if (s && e) {
    if (s === e) return s;
    return `${s} → ${e}`;
  }
  return s || e || "All Time";
}

const COLUMN_LABELS = {
  date: "Date",
  agent: "Agent",
  team: "Team",
  region: "Region",
  department: "Department",
  status: "Status",
  category: "Category",
  label: "Category",
  campaign: "Campaign",
  metric_name: "Metric",
  record_id: "Record ID",
  quantity: "Quantity",
  value: "Value",
  source_file_name: "Source File",
};

const KPI_DEFS = [
  { key: "total_records", label: "Total Records" },
  { key: "total_value", label: "Total Value" },
  { key: "total_quantity", label: "Total Quantity" },
  { key: "unique_agents", label: "Active Agents" },
  { key: "unique_teams", label: "Teams" },
  { key: "unique_regions", label: "Regions" },
];

function ChartBlock({ title, children }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h3 className="mb-3 font-heading text-sm font-semibold text-foreground">{title}</h3>
      <div className="h-56">{children}</div>
    </div>
  );
}

function DetailTable({ table }) {
  const [page, setPage] = useState(0);
  const perPage = 25;
  const rows = table?.rows || [];
  const headers = table?.headers || [];
  const pageCount = Math.max(1, Math.ceil(rows.length / perPage));
  const current = Math.min(page, pageCount - 1);
  const slice = rows.slice(current * perPage, current * perPage + perPage);

  if (rows.length === 0) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="max-h-[480px] overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted/60 backdrop-blur">
            <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              {headers.map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2.5 font-medium">
                  {COLUMN_LABELS[h] || h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {slice.map((row, i) => (
              <tr key={i} className="hover:bg-accent/30">
                {headers.map((h) => (
                  <td key={h} className="whitespace-nowrap px-3 py-2 text-foreground">
                    {h === "quantity" || h === "value" ? fmt(Number(row[h])) : (row[h] ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t border-border bg-card px-3 py-2 text-xs text-muted-foreground">
        <span>
          Showing {current * perPage + 1}–{Math.min((current + 1) * perPage, rows.length)} of {nf.format(rows.length)}
        </span>
        <div className="flex gap-1">
          <button
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
            className="rounded border border-border px-2 py-0.5 text-xs hover:bg-accent disabled:opacity-40"
          >
            Previous
          </button>
          <button
            disabled={current >= pageCount - 1}
            onClick={() => setPage(current + 1)}
            className="rounded border border-border px-2 py-0.5 text-xs hover:bg-accent disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}

function MetaItem({ label, value }) {
  return (
    <div>
      <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-0.5 truncate text-sm font-medium text-foreground">{value || "—"}</div>
    </div>
  );
}

function normalizeReportModel(rawModel, report) {
  const source = rawModel || {};

  if (source.period && source.kpis && source.methodology) {
    return {
      ...source,
      analyses: source.analyses || [],
      charts: source.charts || {},
      kpi_list: source.kpi_list || null,
    };
  }

  const rawAnalyses = Array.isArray(source.analyses) ? source.analyses : [];
  const periodStart = report?.period_start ?? source?.periodStart;
  const periodEnd = report?.period_end ?? source?.periodEnd;
  const periodLabel = formatPeriodRange(periodStart, periodEnd);

  const analyses = rawAnalyses.map((a) => {
    const visualisations =
      Array.isArray(a.visualisations) && a.visualisations.length
        ? a.visualisations
        : ["BAR", "TABLE"];

    const rows = (a.rows || []).map((r) => {
      const raw = r.value ?? r.count ?? 0;
      const numeric = typeof raw === "number" ? raw : Number(raw) || 0;
      return {
        label: r.dimension ?? r.label ?? "—",
        value: numeric,
        count: numeric,
      };
    });

    return {
      id: a.analysisId || a.analysisName || "analysis",
      name: a.analysisName || "Analysis",
      dimension: a.dimension || "Category",
      measure: a.measure || a.dimension || "Count",
      aggregation: a.aggregation || "COUNT",
      total: typeof a.total === "number" ? a.total : rows.reduce((s, r) => s + r.value, 0),
      visualisations,
      rows,
    };
  });

  const primary = analyses[0];
  const sourceRecords = source.sourceRecords || 0;
  const displayedTotal = primary ? primary.total : 0;
  const charts = {};

  const methodSourceFiles = (report?.source_files || source.sourceFiles || [])
    .map((f) => (typeof f === "string" ? f : f?.name || f?.fileName))
    .filter(Boolean);

  return {
    title: report?.name || source.reportName || "SDIP Report",
    dataset_label: report?.dataset_id || source.datasetId || "—",
    period: { label: periodLabel },
    report_ref: report?.id || "Preview",
    version: report?.version || 1,
    generated_at: new Date().toISOString(),
    generated_by: "—",
    is_demo: false,

    summary: primary
      ? `${primary.name} analysis contains ${primary.rows.length} result categories from ${sourceRecords} source records.`
      : `This report contains ${sourceRecords} source records.`,

    kpi_list: [
      { key: "total_records", label: "Total Records" },
      { key: "displayed_total", label: "Displayed Total" },
      { key: "categories", label: "Categories" },
      { key: "excluded_records", label: "Excluded (≤5)" },
    ],
    kpis: {
      total_records: sourceRecords,
      displayed_total: primary ? displayedTotal : null,
      categories: primary ? primary.rows.length : null,
      excluded_records: primary ? Math.max(0, sourceRecords - displayedTotal) : null,
      total_value: null,
      total_quantity: null,
      unique_agents: null,
      unique_teams: null,
      unique_regions: null,
    },

    analyses,
    charts,

    table: {
      headers: ["label", "value"],
      rows: primary ? primary.rows.map((r) => ({ label: r.label, value: r.value })) : [],
    },

    methodology: {
      dataset: report?.dataset_id || source.datasetId || "—",
      reporting_period: periodLabel,
      filters: "None",
      records_included: sourceRecords,
      data_range: periodLabel,
      source_files: methodSourceFiles,
      pipeline: "Records were processed through the SDIP ingestion and analytical pipeline.",
    },
  };
}

function AnalysisBlock({ analysis }) {
  const topRows = (analysis.rows || []).slice(0, 15);
  if (topRows.length === 0) return null;

  const total = analysis.total || topRows.reduce((s, r) => s + r.value, 0);
  const supports = (v) => analysis.visualisations.includes(v);
  const showBar = supports("BAR") || supports("COLUMN");
  const showPie = supports("PIE");
  const showTable = supports("TABLE");

  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading text-sm font-semibold uppercase tracking-wide text-foreground">
          {analysis.name} — by {analysis.dimension}
        </h3>
        <div className="text-xs text-muted-foreground">
          Top {topRows.length} of {analysis.rows.length} categories · total {fmt(total)}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {showBar && (
          <ChartBlock title={`Top categories — ${analysis.dimension}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topRows} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} />
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="label" width={150} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="value" name={analysis.measure || "Count"} fill={C1} radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartBlock>
        )}

        {showPie && (
          <ChartBlock title={`${analysis.name} distribution`}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={topRows}
                  dataKey="value"
                  nameKey="label"
                  innerRadius={45}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {topRows.map((entry, i) => (
                    <Cell key={entry.label} fill={[C1, C2, C3, ...EXTRA][i % 7]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </ChartBlock>
        )}
      </div>

      {showTable && <DetailTable table={{ headers: ["label", "value"], rows: analysis.rows }} />}
    </div>
  );
}

export default function ReportPreview({ model: rawModel, report }) {
  const model = normalizeReportModel(rawModel, report);
  const kpiDefs = model.kpi_list || KPI_DEFS;
  const analyses = model.analyses || [];

  return (
    <div className="space-y-5">
      {/* Cover / header */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="h-1.5 bg-primary" />
        <div className="p-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex h-10 items-center rounded-lg bg-white px-2.5">
              <SecutelLogo className="h-7" />
            </div>
            <div className="text-right">
              <div className="font-heading text-sm font-semibold text-primary">SDIP</div>
              <div className="text-xs text-muted-foreground">Secutel Data Insights Platform</div>
            </div>
          </div>

          <h2 className="mt-5 font-display text-2xl font-semibold text-foreground">{model.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {model.period?.label}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-5 sm:grid-cols-3 lg:grid-cols-6">
            <MetaItem label="Report ID" value={model.report_ref} />
            <MetaItem label="Version" value={model.version ? `v${model.version}` : "—"} />
            <MetaItem label="Period" value={model.period?.label} />
            <MetaItem label="Generated" value={model.generated_at?.slice(0, 10)} />
            <MetaItem label="Prepared by" value={model.generated_by} />
            <MetaItem label="Status" value={report ? "Saved to history" : "Preview only"} />
          </div>
        </div>
      </div>

      {model.is_demo && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          Sample data — this report includes demo records and does not represent actual Secutel operational performance.
        </div>
      )}

      {/* Executive summary */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wide text-foreground">
          Executive Summary
        </h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{model.summary}</p>
      </div>

      {/* KPIs — the period is only shown once, in the header above */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpiDefs.map((k) => (
          <div key={k.key} className="rounded-xl border border-border bg-card p-4">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              {k.label}
            </div>
            <div className="mt-1 font-heading text-xl font-semibold text-foreground">
              {fmt(model.kpis?.[k.key])}
            </div>
          </div>
        ))}
      </div>

      {/* Analyses */}
      {analyses.length > 0 && (
        <div className="space-y-4">
          {analyses.map((a) => (
            <AnalysisBlock key={a.id} analysis={a} />
          ))}
        </div>
      )}

      {/* Methodology */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="mb-3 font-heading text-sm font-semibold uppercase tracking-wide text-foreground">
          Data Sources & Methodology
        </h3>
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Source dataset</dt>
            <dd className="text-right font-medium text-foreground">{model.methodology?.dataset || "—"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Reporting period</dt>
            <dd className="text-right font-medium text-foreground">
              {model.methodology?.reporting_period || "—"}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Filters applied</dt>
            <dd className="text-right font-medium text-foreground">{model.methodology?.filters || "None"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Records included</dt>
            <dd className="text-right font-medium text-foreground">
              {fmt(model.methodology?.records_included)}
            </dd>
          </div>
        </dl>
        {(model.methodology?.source_files || []).length > 0 && (
          <div className="mt-3 border-t border-border pt-3 text-sm">
            <span className="text-muted-foreground">Source files: </span>
            <span className="text-foreground">{model.methodology.source_files.join(", ")}</span>
          </div>
        )}
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {model.methodology?.pipeline}
        </p>
      </div>
    </div>
  );
}