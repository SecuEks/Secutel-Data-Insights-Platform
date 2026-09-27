// @ts-nocheck
import React, { useEffect, useMemo, useState } from "react";
import { Eye, FileText, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";

// ---------------------------------------------------------------------------
// SDIP API client — mirrors the pattern used by Reports.jsx.
// ---------------------------------------------------------------------------
const API_BASE =
  import.meta.env?.VITE_API_BASE_URL || "http://127.0.0.1:4000";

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
    throw new Error(
      `${options.method || "GET"} ${path} → ${res.status} ${text}`,
    );
  }
  if (res.status === 204) return null;
  return res.json();
}

function unwrap(json) {
  if (json && typeof json === "object" && "data" in json) return json.data;
  return json;
}

const REPORT_TYPES = [
  { id: "VV_MAINTENANCE", name: "VV Maintenance" },
  { id: "INACTIVE_CAMERAS", name: "Inactive Cameras" },
];

export default function ReportBuilder({
  datasets = [],
  onGenerated,
  // Controlled-collapse props. Optional — if not provided, the builder
  // manages its own open/closed state.
  collapsed: controlledCollapsed,
  onCollapsedChange,
}) {
  const { toast } = useToast();

  const [title, setTitle] = useState("");
  const [reportType, setReportType] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [fileId, setFileId] = useState("");
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [cleaningMode, setCleaningMode] = useState("CLEAN");

  const [files, setFiles] = useState([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [submitting, setSubmitting] = useState("");

  // Controlled / uncontrolled collapse pattern.
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const collapsed =
    controlledCollapsed === undefined
      ? internalCollapsed
      : controlledCollapsed;

  const setCollapsed = (value) => {
    if (onCollapsedChange) {
      onCollapsedChange(value);
    } else {
      setInternalCollapsed(value);
    }
  };

  // Reload source files whenever the dataset changes.
  useEffect(() => {
    if (!datasetId) {
      setFiles([]);
      setFileId("");
      return;
    }
    let cancelled = false;
    setLoadingFiles(true);

    apiFetch(
      `/api/reports/options?datasetId=${encodeURIComponent(datasetId)}`,
    )
      .then((json) => {
        if (cancelled) return;
        const data = unwrap(json);
        setFiles(Array.isArray(data?.files) ? data.files : []);
      })
      .catch((err) => {
        if (cancelled) return;
        toast({
          variant: "destructive",
          title: "Could not load source files",
          description: err.message,
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingFiles(false);
      });

    return () => {
      cancelled = true;
    };
  }, [datasetId, toast]);

  const selectedReportTypeName = useMemo(
    () => REPORT_TYPES.find((t) => t.id === reportType)?.name || "",
    [reportType],
  );

  const selectedFileName = useMemo(() => {
    const f = files.find((x) => x.id === fileId);
    if (!f) return "";
    const count = f.record_count ?? 0;
    return `${f.filename} (${count.toLocaleString("en-ZA")} records)`;
  }, [files, fileId]);

  const canSubmit = Boolean(title.trim() && reportType && datasetId && fileId);

  const submit = async (previewOnly) => {
    if (!canSubmit) {
      toast({
        variant: "destructive",
        title: "Missing fields",
        description:
          "Please fill in report name, report type, dataset, and source file.",
      });
      return;
    }

    setSubmitting(previewOnly ? "preview" : "generate");

    try {
      const body = {
        title: title.trim(),
        report_type: reportType,
        dataset_id: datasetId,
        file_id: fileId,
        period_from: periodFrom || undefined,
        period_to: periodTo || undefined,
        cleaning_mode: cleaningMode,
        preview_only: previewOnly,
      };

      const json = await apiFetch("/api/reports/generate", {
        method: "POST",
        body: JSON.stringify(body),
      });

      const data = unwrap(json);
      const savedReport = data?.report ?? null;
      const model = data?.result ?? null;

      if (!model) {
        throw new Error("Server did not return a report model");
      }

      onGenerated?.(model, savedReport, previewOnly);

      toast({
        title: previewOnly ? "Preview ready" : "Report saved",
        description: previewOnly
          ? "Review the report before generating the final version."
          : "The report has been added to history.",
      });

      // Auto-collapse only after a full generation, not after preview.
      if (!previewOnly) {
        setCollapsed(true);
      }
    } catch (err) {
      toast({
        variant: "destructive",
        title: previewOnly ? "Preview failed" : "Generation failed",
        description: err.message,
      });
    } finally {
      setSubmitting("");
    }
  };

  // -----------------------------------------------------------------------
  // Collapsed state — compact summary bar with expand action.
  // -----------------------------------------------------------------------
  if (collapsed) {
    return (
      <div className="rounded-xl border border-border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Report builder
            </div>
            <div className="truncate text-sm font-medium text-foreground">
              {title.trim() || "Untitled report"}
              {selectedReportTypeName ? ` · ${selectedReportTypeName}` : ""}
            </div>
            {selectedFileName && (
              <div className="truncate text-xs text-muted-foreground">
                {selectedFileName}
              </div>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCollapsed(false)}
          >
            <Pencil className="mr-2 h-3.5 w-3.5" />
            Edit configuration
          </Button>
        </div>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Expanded state — the full form.
  // -----------------------------------------------------------------------
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h3 className="font-heading text-sm font-semibold text-foreground">
            Report Builder
          </h3>
          <p className="text-xs text-muted-foreground">
            Configure the report type, dataset, source file, cleaning mode
            and reporting period.
          </p>
        </div>
        {(title.trim() || datasetId) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCollapsed(true)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Hide
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {/* Report name */}
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">
            Report name <span className="text-destructive">*</span>
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. VV Weekly — Week 39, 2026"
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        {/* Report type */}
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">
            Report type <span className="text-destructive">*</span>
          </label>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Select report type</option>
            {REPORT_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        {/* Dataset */}
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">
            Dataset <span className="text-destructive">*</span>
          </label>
          <select
            value={datasetId}
            onChange={(e) => {
              setDatasetId(e.target.value);
              setFileId("");
            }}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Select dataset</option>
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name || d.dataset_name || d.id}
              </option>
            ))}
          </select>
        </div>

        {/* Source file */}
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">
            Source file <span className="text-destructive">*</span>
          </label>
          <select
            value={fileId}
            onChange={(e) => setFileId(e.target.value)}
            disabled={!datasetId || loadingFiles}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
          >
            <option value="">
              {!datasetId
                ? "Select a dataset first"
                : loadingFiles
                ? "Loading…"
                : "Select a source file"}
            </option>
            {files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.filename} ({f.record_count ?? 0} records)
              </option>
            ))}
          </select>
        </div>

        {/* Start date */}
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">
            Start date
          </label>
          <input
            type="date"
            value={periodFrom}
            onChange={(e) => setPeriodFrom(e.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        {/* End date */}
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">
            End date
          </label>
          <input
            type="date"
            value={periodTo}
            onChange={(e) => setPeriodTo(e.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        {/* Cleaning mode */}
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">
            Data cleaning
          </label>
          <select
            value={cleaningMode}
            onChange={(e) => setCleaningMode(e.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="CLEAN">
              Cleaned — canonical operational categories (recommended)
            </option>
            <option value="RAW">
              Raw — every message exactly as the device reported it
            </option>
          </select>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
  {/* Cleaned mode collapses raw values into the canonical categories
  defined for this report type — for example, error-message variants
  in VV Maintenance. Raw mode shows every value exactly as it
  appeared in the source file, for audit or ad-hoc investigation. */}
  Cleaned mode collapses raw values into the canonical categories
defined for this report type — for example, error-message variants
in VV Maintenance. Raw mode shows every value exactly as it
appeared in the source file, for audit or ad-hoc investigation.
</p>
        </div>
      </div>

      {/* Selected summary */}
      {(selectedReportTypeName || selectedFileName) && (
        <div className="mt-4 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          {selectedReportTypeName && (
            <div>
              Selected report:{" "}
              <span className="font-medium text-foreground">
                {selectedReportTypeName}
              </span>
            </div>
          )}
          {selectedFileName && (
            <div>
              Source:{" "}
              <span className="font-medium text-foreground">
                {selectedFileName}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => submit(true)}
          disabled={!canSubmit || !!submitting}
        >
          <Eye className="mr-2 h-4 w-4" />
          {submitting === "preview" ? "Loading…" : "Preview"}
        </Button>
        <Button
          onClick={() => submit(false)}
          disabled={!canSubmit || !!submitting}
        >
          <FileText className="mr-2 h-4 w-4" />
          {submitting === "generate" ? "Generating…" : "Generate report"}
        </Button>
      </div>
    </div>
  );
}