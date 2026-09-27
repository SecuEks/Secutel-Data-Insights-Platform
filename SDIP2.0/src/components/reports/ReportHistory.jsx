// @ts-nocheck
import React from "react";
import { Eye, Trash2, Download, Loader2, FileText } from "lucide-react";
import StatusBadge from "@/components/sdip/StatusBadge";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// Human-readable labels for server report_type values.
const REPORT_TYPE_LABELS = {
  VV_MAINTENANCE: "VV Maintenance",
  INACTIVE_CAMERAS: "Inactive Cameras",
};

// The server currently supports these formats for every saved report.
// If you later gate formats per-report, replace this with r.export_formats.
const DEFAULT_EXPORT_FORMATS = ["pdf", "xlsx", "csv"];

function formatDate(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return "—";
  }
}

function reportTypeLabel(r) {
  if (!r.report_type) return "Report";
  return REPORT_TYPE_LABELS[r.report_type] || r.report_type;
}

export default function ReportHistory({
  reports,
  isLoading,
  canExport,
  onView,
  onExport,
  onDelete,
  exporting,
}) {
  if (isLoading) return <LoadingState />;

  if ((reports || []).length === 0) {
    return (
      <EmptyState
        icon={FileText}
        title="No reports yet"
        description="Generate your first report from the builder above — it will be saved here with its version and configuration."
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50">
          <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
            <th className="px-4 py-3 font-medium">Report</th>
            <th className="px-4 py-3 font-medium">Version</th>
            <th className="px-4 py-3 font-medium">Period</th>
            <th className="px-4 py-3 font-medium">Dataset</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Exports</th>
            <th className="px-4 py-3 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {reports.map((r) => {
            // A row is viewable if the server gave us the identifiers
            // needed to rebuild the model on demand. The new
            // /api/reports/:id/model endpoint does exactly that.
            const canView = Boolean(
              r.report_type && r.dataset_id && r.file_id
            );

            const periodStart = r.period_start ?? r.period_from;
            const periodEnd = r.period_end ?? r.period_to;
            const periodLabel =
              periodStart || periodEnd
                ? `${periodStart || "—"} → ${periodEnd || "—"}`
                : "All time";

            const datasetLabel =
              r.dataset_name || r.dataset_id || "All datasets";

            const exportFormats =
              (r.export_formats && r.export_formats.length
                ? r.export_formats
                : DEFAULT_EXPORT_FORMATS
              ).map((f) => String(f).toLowerCase());

            const isExportingRow = Boolean(
              exporting && exporting.startsWith(`${r.id}:`)
            );

            return (
              <tr key={r.id} className="hover:bg-accent/30">
                <td className="px-4 py-3">
                  <div className="font-medium text-foreground">
                    {r.title || r.name || "Untitled report"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {reportTypeLabel(r)}
                    {" · "}
                    {r.created_by || r.created_by_name || "Unknown"}
                    {" · "}
                    {formatDate(r.created_date || r.created_at)}
                  </div>
                </td>

                <td className="px-4 py-3">
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                    v{r.version || 1}
                  </span>
                </td>

                <td className="px-4 py-3 text-muted-foreground">
                  {periodLabel}
                </td>

                <td className="px-4 py-3 text-muted-foreground">
                  {datasetLabel}
                </td>

                <td className="px-4 py-3">
                  {r.status ? (
                    <StatusBadge status={r.status} />
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                      Ready
                    </span>
                  )}
                </td>

                <td className="px-4 py-3">
                  <div className="flex gap-1">
                    {exportFormats.map((f) => (
                      <span
                        key={f}
                        className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </td>

                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end gap-1">
                    {/* View — always enabled when the row has the
                        identifiers needed to rebuild the model. */}
                    <button
                      onClick={() => canView && onView?.(r)}
                      disabled={!canView}
                      className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                      title={
                        canView
                          ? "View report"
                          : "This report is missing identifiers needed to rebuild it"
                      }
                    >
                      <Eye className="h-4 w-4" />
                    </button>

                    {/* Export dropdown — always rendered when the
                        user has export permission. */}
                    {canExport && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                            title="Export"
                            disabled={isExportingRow}
                          >
                            {isExportingRow ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Export as</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => onExport?.(r, "pdf")}
                          >
                            PDF — management report
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onExport?.(r, "xlsx")}
                          >
                            Excel — analytical workbook
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onExport?.(r, "csv")}
                          >
                            CSV — tabular data
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}

                    <button
                      onClick={() => onDelete?.(r)}
                      className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      title="Delete report"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}