// @ts-nocheck
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/sdip/PageHeader";
import ReportBuilder from "@/components/reports/ReportBuilder";
import ReportPreview from "@/components/reports/ReportPreview";
import ReportHistory from "@/components/reports/ReportHistory";
import { useToast } from "@/components/ui/use-toast";
import { hasPermission } from "@/lib/permissions";
import { useAuth } from "@/lib/AuthContext";
import { downloadReport, reportErrorMessage } from "@/lib/reportDownload";

const API_BASE = import.meta.env?.VITE_API_BASE_URL || "http://127.0.0.1:4000";

function getToken() {
  return (
    localStorage.getItem("sdip_token") ||
    localStorage.getItem("token") ||
    "sdip-local-dev-token"
  );
}

async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${getToken()}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${options.method || "GET"} ${path} → ${res.status} ${text}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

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

  const canCreate = hasPermission(user, "create_reports");
  const canExport = hasPermission(user, "export_reports");

  const { data: reports, isLoading } = useQuery({
    queryKey: ["reports"],
    queryFn: async () => {
      const json = await apiFetch("/api/reports?limit=50");
      const list = unwrap(json) || [];
      return Array.isArray(list) ? list.map(mapReport) : [];
    },
    refetchOnWindowFocus: false,
  });

  const { data: datasets } = useQuery({
    queryKey: ["datasets"],
    queryFn: async () => {
      const json = await apiFetch("/api/datasets");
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
      const json = await apiFetch(`/api/reports/${r.id}/model`);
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
      await apiFetch(`/api/reports/${r.id}`, { method: "DELETE" });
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

      {/* Sticky export toolbar — visible whenever a saved report is open */}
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

      {canCreate && (
        <ReportBuilder
          datasets={datasets || []}
          onGenerated={handleGenerated}
          collapsed={builderCollapsed}
          onCollapsedChange={setBuilderCollapsed}
        />
      )}

      {previewModel && (
        <div id="report-preview" className="scroll-mt-24">
          <ReportPreview
            model={previewModel}
            report={previewReport}
            // canExport={canExport}
            // onExportDone={() =>
            //   qc.invalidateQueries({ queryKey: ["reports"] })
            // }
          />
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
          onView={handleView}
          onExport={handleExport}
          onDelete={handleDelete}
          exporting={exporting}
        />
      </div>
    </div>
  );
}