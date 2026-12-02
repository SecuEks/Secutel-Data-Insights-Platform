// @ts-nocheck
import React, { useMemo } from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, Legend
} from "recharts";
import { Zap } from "lucide-react"; // Imported the Zap icon for the Key Findings
import SecutelLogo from "@/components/sdip/SecutelLogo";
import useTablePagination from "@/hooks/useTablePagination";
import TablePagination from "@/components/ui/table-pagination";

// STRICT SYSTEM COLORS
const C1 = "#e11d48"; // System Red (Current Week)
const C2 = "#3b82f6"; // System Blue (Previous Week)
const C3 = "hsl(var(--chart-3))";
const EXTRA = ["#a1a1aa", "#71717a", "#f59e0b", "#0ea5e9", "#84cc16", "#a855f7", "#14b8a6"];

const nf = new Intl.NumberFormat("en-ZA");
const fmt = (v) => {
  if (v === null || v === undefined || v === "") return "—";
  return typeof v === "number" ? nf.format(v) : v;
};

function formatPeriodDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });
}

function formatPeriodRange(start, end) {
  const s = formatPeriodDate(start);
  const e = formatPeriodDate(end);
  if (!s && !e) return "All Time";
  if (s && e) return s === e ? s : `${s} → ${e}`;
  return s || e || "All Time";
}

const COLUMN_LABELS = {
  date: "Date", agent: "Agent", team: "Team", region: "Region", department: "Department",
  status: "Status", category: "Category", label: "Category", campaign: "Campaign",
  metric_name: "Metric", record_id: "Record ID", quantity: "Quantity", value: "Report period count",
  secondaryValue: "Previous Week", source_file_name: "Source File",
};

const KPI_DEFS = [
  { key: "total_records", label: "Total Records" },
  { key: "total_value", label: "Total Value" },
  { key: "total_quantity", label: "Total Quantity" },
  { key: "unique_agents", label: "Active Agents" },
  { key: "unique_teams", label: "Teams" },
  { key: "unique_regions", label: "Regions" },
];

function ChartBlock({ title, children, className = "" }) {
  return (
    <div className={`rounded-xl border border-border bg-card p-4 ${className}`}>
      <h3 className="mb-3 font-heading text-sm font-semibold text-foreground">{title}</h3>
      <div className="h-64">{children}</div>
    </div>
  );
}

function DetailTable({ table, columnLabels = {} }) {
  const rows = table?.rows || [];
  const headers = table?.headers || [];
  const pagination = useTablePagination(rows);

  if (rows.length === 0) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="max-h-[480px] overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted/60 backdrop-blur">
            <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              {headers.map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2.5 font-medium">
                  {columnLabels[h] || COLUMN_LABELS[h] || h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pagination.visibleItems.map((row, i) => (
              <tr key={i} className="hover:bg-accent/30">
                {headers.map((h) => (
                  <td key={h} className="whitespace-nowrap px-3 py-2 text-foreground">
                    {h === "quantity" || h === "value" || h === "secondaryValue" 
                      ? fmt(Number(row[h])) 
                      : (row[h] ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-border bg-card px-3 py-2">
        <TablePagination
          totalItems={rows.length}
          currentPage={pagination.currentPage}
          pageCount={pagination.pageCount}
          showAll={pagination.showAll}
          onPageChange={pagination.setPage}
          onShowAllChange={pagination.setShowAll}
        />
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
    return { ...source, analyses: source.analyses || [], charts: source.charts || {}, kpi_list: source.kpi_list || null, insights: source.insights || [] };
  }

  const rawAnalyses = Array.isArray(source.analyses) ? source.analyses : [];
  const periodStart = report?.period_start ?? source?.periodStart;
  const periodEnd = report?.period_end ?? source?.periodEnd;
  const periodLabel = formatPeriodRange(periodStart, periodEnd);

  const analyses = rawAnalyses.map((a) => {
    const visualisations = Array.isArray(a.visualisations) && a.visualisations.length ? a.visualisations : ["BAR", "TABLE"];

    const rows = (a.rows || []).map((r) => {
      const raw = r.value ?? r.count ?? 0;
      const numeric = typeof raw === "number" ? raw : Number(raw) || 0;
      const rawSec = r.secondaryValue;
      const secNumeric = typeof rawSec === "number" ? rawSec : (rawSec ? Number(rawSec) : undefined);
      
      return {
        label: r.dimension ?? r.label ?? "—",
        value: numeric,
        count: numeric,
        secondaryValue: secNumeric,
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
      isComparison: a.secondaryMeasure !== undefined || rows.some(r => r.secondaryValue !== undefined),
    };
  });

  const primary = analyses[0];
  const sourceRecords = source.sourceRecords || 0;
  const displayedTotal = primary ? primary.total : 0;
  
  const methodSourceFiles = (report?.source_files || source.sourceFiles || [])
    .map((f) => (typeof f === "string" ? f : f?.name || f?.fileName)).filter(Boolean);

  return {
    title: report?.name || source.reportName || "SDIP Report",
    dataset_label: report?.dataset_id || source.datasetId || "—",
    period: { label: periodLabel },
    report_ref: report?.id || "Preview",
    version: report?.version || 1,
    generated_at: new Date().toISOString(),
    generated_by: "—",
    is_demo: false,
    summary: primary ? `${primary.name} analysis contains ${primary.rows.length} result categories from ${sourceRecords} source records.` : `This report contains ${sourceRecords} source records.`,
    insights: source.insights || [], // <-- PASSED THROUGH FROM BACKEND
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
      total_value: null, total_quantity: null, unique_agents: null, unique_teams: null, unique_regions: null,
    },
    analyses, charts: {},
    table: { headers: ["label", "value"], rows: primary ? primary.rows.map((r) => ({ label: r.label, value: r.value })) : [] },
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

function truncateLabel(str, maxLength = 22) {
  if (!str) return "";
  return str.length > maxLength ? str.substring(0, maxLength) + "..." : str;
}

function AnalysisBlock({ analysis }) {
  const allRows = analysis.rows || [];
  const topRows = allRows.slice(0, 15);
  const remainingRows = allRows.slice(15);
  
  if (topRows.length === 0) return null;

  // Only show comparison if there is actual Previous Week data
  const hasSecondaryData = allRows.some(r => (r.secondaryValue || 0) > 0);
  const isRealComparison = analysis.isComparison && hasSecondaryData;

  const chartData = [...topRows];
  if (remainingRows.length > 0) {
    const otherValue = remainingRows.reduce((sum, r) => sum + r.value, 0);
    const otherSecondary = remainingRows.reduce((sum, r) => sum + (r.secondaryValue || 0), 0);
    if (otherValue > 0 || otherSecondary > 0) {
      chartData.push({
        label: `Other (${remainingRows.length} categories)`,
        value: otherValue,
        secondaryValue: otherSecondary,
      });
    }
  }

  const total = analysis.total || 0;
  const supports = (v) => analysis.visualisations.includes(v);
  const showBar = supports("BAR");
  const showColumn = supports("COLUMN") && !showBar;
  const showPie = supports("PIE") && !isRealComparison; 
  const showTable = supports("TABLE");

  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading text-sm font-semibold uppercase tracking-wide text-foreground">
          {analysis.name} {isRealComparison ? "— Week-over-Week" : `— by ${analysis.dimension}`}
        </h3>
        <div className="text-xs text-muted-foreground">
          Top {topRows.length} of {allRows.length} categories ·{" "}
          {isRealComparison ? "Current total" : "Report total"} {fmt(total)}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {showBar && (
          <ChartBlock 
            title={isRealComparison ? "Error Comparison (Current vs Previous)" : `Top categories — ${analysis.dimension}`}
            className={showPie ? "" : "lg:col-span-2"}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart 
                data={chartData} 
                layout="vertical" 
                margin={{ left: 20, right: 20 }}
                barGap={2}
              >
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} />
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis 
                  type="category" 
                  dataKey="label" 
                  width={150} 
                  tick={{ fontSize: 10 }} 
                  tickFormatter={(val) => truncateLabel(val, 22)}
                />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 10 }} />
                
                {/* Current Week Bar (System Red) */}
                <Bar 
                  dataKey="value" 
                  name={isRealComparison ? "Current Week" : "Report period count"} 
                  fill={C1} 
                  radius={[0, 3, 3, 0]} 
                />
                
                {/* Previous Week Bar (System Blue) */}
                {isRealComparison && (
                  <Bar 
                    dataKey="secondaryValue" 
                    name="Previous Week" 
                    fill={C2} 
                    radius={[0, 3, 3, 0]} 
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </ChartBlock>
        )}

        {showColumn && (
          <ChartBlock
            title={isRealComparison ? "Error Comparison (Current vs Previous)" : `Top categories — ${analysis.dimension}`}
            className={showPie ? "" : "lg:col-span-2"}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ left: 10, right: 20, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" />
                <YAxis type="number" tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 10 }} />
                <Bar dataKey="value" name={isRealComparison ? "Current Week" : "Report period count"} fill={C1} />
                {isRealComparison && <Bar dataKey="secondaryValue" name="Previous Week" fill={C2} />}
              </BarChart>
            </ResponsiveContainer>
          </ChartBlock>
        )}

        {showPie && (
          <ChartBlock title={`${analysis.name} distribution`}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="label"
                  cx="35%"
                  innerRadius={40}
                  outerRadius={70}
                  paddingAngle={2}
                >
                  {chartData.map((entry, i) => (
                    <Cell key={entry.label} fill={[C1, C2, C3, ...EXTRA][i % 7]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => fmt(value)} />
                <Legend wrapperStyle={{ fontSize: 10 }} layout="vertical" align="right" verticalAlign="middle" />
              </PieChart>
            </ResponsiveContainer>
          </ChartBlock>
        )}
      </div>

      {showTable && (
        <DetailTable 
          table={{ 
            headers: isRealComparison ? ["label", "value", "secondaryValue"] : ["label", "value"], 
            rows: allRows 
          }}
          columnLabels={isRealComparison ? { value: "Current Week" } : {}}
        />
      )}
    </div>
  );
}

export default function ReportPreview({ model: rawModel, report }) {
  const model = useMemo(() => normalizeReportModel(rawModel, report), [rawModel, report]);
  const kpiDefs = model.kpi_list || KPI_DEFS;
  const analyses = model.analyses || [];

  return (
    <div className="space-y-5">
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
          <p className="mt-1 text-sm text-muted-foreground">{model.period?.label}</p>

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

      {Array.isArray(model.warnings) && model.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="font-medium">This report has warnings</div>
          <ul className="mt-1 list-disc pl-5 space-y-0.5">
            {model.warnings.map((w, i) => (<li key={i}>{w}</li>))}
          </ul>
        </div>
      )}

      {/* KEY FINDINGS BLOCK */}
      <div className="rounded-xl border border-border bg-card p-5 bg-gradient-to-br from-card to-muted/20">
        <h3 className="mb-3 flex items-center gap-2 font-heading text-sm font-bold uppercase tracking-wide text-foreground">
          <Zap className="h-4 w-4 text-primary" />
          Key Findings
        </h3>
        
        {model.insights && model.insights.length > 0 ? (
          <ul className="space-y-2">
            {model.insights.map((insight, idx) => {
              // Parse **bold** markdown syntax
              const parts = insight.split(/(\*\*.*?\*\*)/g);
              return (
                <li key={idx} className="text-sm leading-relaxed text-muted-foreground flex gap-2 items-start">
                  <span className="text-primary mt-1.5 h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                  <span>
                    {parts.map((part, i) => 
                      part.startsWith('**') && part.endsWith('**') 
                        ? <strong key={i} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>
                        : <span key={i}>{part}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">{model.summary}</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpiDefs.map((k) => (
          <div key={k.key} className="rounded-xl border border-border bg-card p-4">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{k.label}</div>
            <div className="mt-1 font-heading text-xl font-semibold text-foreground">{fmt(model.kpis?.[k.key])}</div>
          </div>
        ))}
      </div>

      {analyses.length > 0 && (
        <div className="space-y-4">
          {analyses.map((a) => (<AnalysisBlock key={a.id} analysis={a} />))}
        </div>
      )}

      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="mb-3 font-heading text-sm font-semibold uppercase tracking-wide text-foreground">Data Sources & Methodology</h3>
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Source dataset</dt><dd className="text-right font-medium text-foreground">{model.methodology?.dataset || "—"}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Reporting period</dt><dd className="text-right font-medium text-foreground">{model.methodology?.reporting_period || "—"}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Filters applied</dt><dd className="text-right font-medium text-foreground">{model.methodology?.filters || "None"}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Records included</dt><dd className="text-right font-medium text-foreground">{fmt(model.methodology?.records_included)}</dd></div>
        </dl>
        {(model.methodology?.source_files || []).length > 0 && (
          <div className="mt-3 border-t border-border pt-3 text-sm">
            <span className="text-muted-foreground">Source files: </span>
            <span className="text-foreground">{model.methodology.source_files.join(", ")}</span>
          </div>
        )}
      </div>
    </div>
  );
}