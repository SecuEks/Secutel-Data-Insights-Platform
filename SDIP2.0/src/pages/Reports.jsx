// @ts-nocheck
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3, FileDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/sdip/PageHeader";
import ReportBuilder from "@/components/reports/ReportBuilder";
import ReportPreview from "@/components/reports/ReportPreview";
import ReportHistory from "@/components/reports/ReportHistory";
import { useToast } from "@/components/ui/use-toast";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { useAuth } from "@/lib/AuthContext";
import { downloadReport, reportErrorMessage } from "@/lib/reportDownload";
import { apiRequest } from "@/api/apiClient";

// ---------------------------------------------------------------------------
// apiRequest already handles the auth header from the same localStorage key
// the rest of the app uses (sdip_access_token). Do NOT reimplement token
// lookup here — that's how Mathibe's requests were silently falling back to
// the legacy super admin token.
// ---------------------------------------------------------------------------

function unwrap(json) {
  if (json && typeof json === "object" && "data" in json) return json.data;
  return json;
}

function mapReport(r) {
  if (!r) return r;
  return {
    ...r,
    title: r.title || r.name || "Untitled report",
    version: r.version || 1,
    report_model: r.report_model || r.reportModel || null,
    created_date: r.created_at || r.created_date || null,
    report_type: r.report_type || r.reportType || null,
  };
}

function mapDataset(d) {
  if (!d) return d;
  return {
    ...d,
    name: d.name || d.dataset_name || "Untitled dataset",
    created_date: d.created_at || d.created_date || null,
  };
}

export default function Reports() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [previewModel, setPreviewModel] = useState(null);
  const [previewReport, setPreviewReport] = useState(null);
  const [exporting, setExporting] = useState("");
  const [builderCollapsed, setBuilderCollapsed] = useState(false);

  const canCreate = hasPermission(user, PERMISSIONS.GENERATE_REPORTS);
  const canPreview =
    hasPermission(user, PERMISSIONS.PREVIEW_REPORTS) || canCreate;
  const canExport = hasPermission(user, PERMISSIONS.EXPORT_REPORTS);

  const { data: prioritySites = [], isLoading: isLoadingPrioritySites, error: prioritySitesError } = useQuery({
    queryKey: ["inactive-priority-sites"],
    queryFn: async () => {
      const json = await apiRequest("/api/dashboard/inactive-priority-sites");
      const result = unwrap(json);
      return Array.isArray(result) ? result : [];
    },
    enabled: hasPermission(user, PERMISSIONS.VIEW_REPORTS),
    refetchOnWindowFocus: false,
  });

  const { data: reports, isLoading } = useQuery({
    queryKey: ["reports"],
    queryFn: async () => {
      const json = await apiRequest("/api/reports?limit=50");
      const list = unwrap(json) || [];
      return Array.isArray(list) ? list.map(mapReport) : [];
    },
    refetchOnWindowFocus: false,
  });

  const { data: datasets } = useQuery({
    queryKey: ["datasets"],
    queryFn: async () => {
      const json = await apiRequest("/api/datasets");
      const list = unwrap(json) || [];
      return Array.isArray(list) ? list.map(mapDataset) : [];
    },
    refetchOnWindowFocus: false,
  });

  const scrollPreview = () => {
    setTimeout(() => {
      document
        .getElementById("report-preview")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  };

  const handleGenerated = (model, report, previewOnly) => {
    setPreviewModel(model);
    setPreviewReport(previewOnly ? null : report);

    if (!previewOnly) {
      qc.invalidateQueries({ queryKey: ["reports"] });
      setBuilderCollapsed(true);
    }
    scrollPreview();
  };

  const handleView = async (r) => {
    try {
      const json = await apiRequest(`/api/reports/${r.id}/model`);
      const payload = unwrap(json);

      if (!payload?.model) {
        throw new Error("Server did not return a report model");
      }

      setPreviewModel(payload.model);
      setPreviewReport(payload.report || r);
      setBuilderCollapsed(true);
      scrollPreview();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not open report",
        description: reportErrorMessage(err),
      });
    }
  };

  const handleExport = async (report, format) => {
    if (!report) return;
    setExporting(`${report.id}:${format}`);
    try {
      const filename = await downloadReport(report, format);
      toast({
        title: "Export ready",
        description: `${filename} has been downloaded.`,
      });
      qc.invalidateQueries({ queryKey: ["reports"] });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Export failed",
        description: reportErrorMessage(err),
      });
    } finally {
      setExporting("");
    }
  };

  const handleDelete = async (r) => {
    if (
      !confirm(
        `Delete report "${r.title}" (v${r.version || 1})? The report and its saved model will be removed from history.`
      )
    )
      return;
    try {
      await apiRequest(`/api/reports/${r.id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["reports"] });
      if (previewReport?.id === r.id) {
        setPreviewModel(null);
        setPreviewReport(null);
      }
      toast({
        title: "Report deleted",
        description: "The report was removed from history.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Delete failed",
        description: reportErrorMessage(err),
      });
    }
  };

  const isExporting = (fmt) =>
    previewReport && exporting === `${previewReport.id}:${fmt}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Build, preview and export reproducible reports — generation and exports are permission-checked and audited server-side."
      />

      <section className="rounded-xl border border-amber-300 bg-amber-50/60 p-5 dark:border-amber-500/30 dark:bg-amber-500/5">
        <div className="mb-4 flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">
            <Clock3 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Top priority: inactive over 24 hours</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Unresolved inactive-camera records grouped by site, ranked by the oldest record.
            </p>
          </div>
        </div>
        {isLoadingPrioritySites ? (
          <p className="text-sm text-muted-foreground">Checking the latest processed inactive-camera reports…</p>
        ) : prioritySitesError ? (
          <p role="alert" className="text-sm text-destructive">
            Could not load inactive-site priorities: {prioritySitesError.message}
          </p>
        ) : prioritySites.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="pb-2 pr-4 font-medium">Priority</th>
                  <th className="pb-2 pr-4 font-medium">Site</th>
                  <th className="pb-2 pr-4 text-right font-medium">Inactive records</th>
                  <th className="pb-2 text-right font-medium">Oldest age</th>
                </tr>
              </thead>
              <tbody>
                {prioritySites.map((site, index) => (
                  <tr key={site.site} className="border-t border-amber-200/70 dark:border-amber-500/20">
                    <td className="py-2 pr-4 font-semibold text-amber-700 dark:text-amber-400">#{index + 1}</td>
                    <td className="py-2 pr-4 font-medium text-foreground">{site.site}</td>
                    <td className="py-2 pr-4 text-right text-foreground">{Number(site.inactiveCount).toLocaleString("en-ZA")}</td>
                    <td className="py-2 text-right font-medium text-amber-700 dark:text-amber-400">
                      {Number(site.oldestAgeHours).toLocaleString("en-ZA")}h
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No unresolved inactive-camera records older than 24 hours were found in the latest processed report.
          </p>
        )}
      </section>

      {previewReport && canExport && (
        <div className="sticky top-0 z-20 -mx-6 border-b border-border bg-background/85 px-6 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/75">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-foreground">
                {previewReport.title || "Report"}
                <span className="ml-2 text-xs text-muted-foreground">
                  v{previewReport.version || 1}
                </span>
              </div>
              <div className="truncate text-xs text-muted-foreground">
                Export this report without scrolling
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() => handleExport(previewReport, "pdf")}
                disabled={!!exporting}
              >
                {isExporting("pdf") ? (
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="mr-2 h-3.5 w-3.5" />
                )}
                PDF
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleExport(previewReport, "xlsx")}
                disabled={!!exporting}
              >
                {isExporting("xlsx") ? (
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="mr-2 h-3.5 w-3.5" />
                )}
                Excel
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleExport(previewReport, "csv")}
                disabled={!!exporting}
              >
                {isExporting("csv") ? (
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="mr-2 h-3.5 w-3.5" />
                )}
                CSV
              </Button>
            </div>
          </div>
        </div>
      )}

      {(canPreview || canCreate) && (
        <ReportBuilder
          datasets={datasets || []}
          onGenerated={handleGenerated}
          collapsed={builderCollapsed}
          onCollapsedChange={setBuilderCollapsed}
          canGenerate={canCreate}
          canPreview={canPreview}
        />
      )}

      {previewModel && (
        <div id="report-preview" className="scroll-mt-24">
          <ReportPreview model={previewModel} report={previewReport} />
        </div>
      )}

      <div>
        <h2 className="mb-3 font-heading text-base font-semibold text-foreground">
          Report History
        </h2>
        <ReportHistory
          reports={reports || []}
          isLoading={isLoading}
          canExport={canExport}
          canDelete={canCreate}
          onView={handleView}
          onExport={handleExport}
          onDelete={handleDelete}
          exporting={exporting}
        />
      </div>
    </div>
  );
}