// @ts-nocheck
import React, { useEffect, useMemo, useState } from "react";
import { Eye, FileText, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { apiRequest } from "@/api/apiClient";

function unwrap(json) {
  if (json && typeof json === "object" && "data" in json) return json.data;
  return json;
}

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value.data)) return value.data;
  return [];
}

export default function ReportBuilder({
  datasets: datasetsProp = [],
  onGenerated,
  collapsed: controlledCollapsed,
  onCollapsedChange,
  canGenerate = true,
  canPreview = true,
}) {
  const { toast } = useToast();
  const datasets = useMemo(() => toArray(datasetsProp), [datasetsProp]);

  const [title, setTitle] = useState("");
  const [reportType, setReportType] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [fileId, setFileId] = useState("");
  const [secondaryFileId, setSecondaryFileId] = useState(""); // <-- New state
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [cleaningMode, setCleaningMode] = useState("CLEAN");

  const [reportTypes, setReportTypes] = useState([]);
  const [loadingReportTypes, setLoadingReportTypes] = useState(true);
  const [files, setFiles] = useState([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [submitting, setSubmitting] = useState("");

  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const collapsed = controlledCollapsed === undefined ? internalCollapsed : controlledCollapsed;
  const selectedReportType = reportTypes.find((type) => type.id === reportType);
  const isConfiguredFamily = Boolean(selectedReportType?.dynamic);

  useEffect(() => {
    let cancelled = false;
    apiRequest("/api/reports/options")
      .then((json) => {
        if (cancelled) return;
        const data = unwrap(json);
        setReportTypes(Array.isArray(data?.reportTypes) ? data.reportTypes : []);
      })
      .catch((err) => {
        if (!cancelled) toast({ variant: "destructive", title: "Could not load report types", description: err?.message });
      })
      .finally(() => {
        if (!cancelled) setLoadingReportTypes(false);
      });
    return () => { cancelled = true; };
  }, [toast]);

  const setCollapsed = (value) => {
    if (onCollapsedChange) onCollapsedChange(value);
    else setInternalCollapsed(value);
  };

  useEffect(() => {
    if (!datasetId) {
      setFiles([]);
      setFileId("");
      setSecondaryFileId("");
      return;
    }

    let cancelled = false;
    setLoadingFiles(true);

    apiRequest(`/api/reports/options?datasetId=${encodeURIComponent(datasetId)}`)
      .then((json) => {
        if (cancelled) return;
        const data = unwrap(json);
        setFiles(Array.isArray(data?.files) ? data.files : []);
        setFileId("");
        setSecondaryFileId("");
      })
      .catch((err) => {
        if (cancelled) return;
        toast({ variant: "destructive", title: "Could not load files", description: err?.message });
      })
      .finally(() => {
        if (!cancelled) setLoadingFiles(false);
      });

    return () => { cancelled = true; };
  }, [datasetId, toast]);

  const selectedReportTypeName = useMemo(
    () => selectedReportType?.name || "",
    [selectedReportType],
  );

  const canSubmit = Boolean(
    title.trim() && reportType && datasetId && fileId && (reportType !== 'CONFIGURATION_ERRORS' || secondaryFileId)
  );

  const submit = async (previewOnly) => {
    if (!canSubmit) {
      toast({ variant: "destructive", title: "Missing fields" });
      return;
    }

    setSubmitting(previewOnly ? "preview" : "generate");

    try {
      const body = {
        title: title.trim(),
        report_type: reportType,
        dataset_id: datasetId,
        file_id: fileId,
        secondary_file_id: secondaryFileId || undefined, // <-- Send secondary file
        period_from: periodFrom || undefined,
        period_to: periodTo || undefined,
        cleaning_mode: cleaningMode,
        preview_only: previewOnly,
      };

      const json = await apiRequest("/api/reports/generate", {
        method: "POST",
        body: JSON.stringify(body),
      });

      const data = unwrap(json);
      const model = data?.result ?? null;

      if (!model) throw new Error("Server did not return a report model");

      onGenerated?.(model, data?.report, previewOnly);
      toast({ title: previewOnly ? "Preview ready" : "Report saved" });

      if (!previewOnly) setCollapsed(true);
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err?.message });
    } finally {
      setSubmitting("");
    }
  };

  const handleReportTypeChange = (nextReportType) => {
    setReportType(nextReportType);
    const nextType = reportTypes.find((type) => type.id === nextReportType);
    if (nextType?.dynamic) {
      setDatasetId(nextType.datasetId);
      setFileId("");
      setSecondaryFileId("");
    }
  };

  if (collapsed) {
    return (
      <div className="rounded-xl border border-border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Report builder</div>
            <div className="truncate text-sm font-medium text-foreground">
              {title.trim() || "Untitled report"}
              {selectedReportTypeName ? ` · ${selectedReportTypeName}` : ""}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setCollapsed(false)}>
            <Pencil className="mr-2 h-3.5 w-3.5" /> Edit configuration
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h3 className="font-heading text-sm font-semibold text-foreground">Report Builder</h3>
          <p className="text-xs text-muted-foreground">Configure the report settings below.</p>
        </div>
        {(title.trim() || datasetId) && (
          <Button variant="ghost" size="sm" onClick={() => setCollapsed(true)}>Hide</Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">Report name <span className="text-destructive">*</span></label>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" placeholder="e.g. Config Errors Weekly" />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">Report type <span className="text-destructive">*</span></label>
          <select value={reportType} onChange={(e) => handleReportTypeChange(e.target.value)} disabled={loadingReportTypes} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
            <option value="">{loadingReportTypes ? "Loading report types…" : "Select report type"}</option>
            {reportTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">Dataset {isConfiguredFamily ? <span className="text-muted-foreground">(configured for this family)</span> : <span className="text-destructive">*</span>}</label>
          <select value={datasetId} onChange={(e) => setDatasetId(e.target.value)} disabled={isConfiguredFamily} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm disabled:opacity-70">
            <option value="">Select dataset</option>
            {datasets.map((d) => <option key={d.id} value={d.id}>{d.name || d.id}</option>)}
          </select>
        </div>

        {/* Primary File Dropdown */}
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">
            {reportType === 'CONFIGURATION_ERRORS' ? 'Present Week File' : 'Source file'} <span className="text-destructive">*</span>
          </label>
          <select value={fileId} onChange={(e) => setFileId(e.target.value)} disabled={!datasetId || loadingFiles} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm disabled:opacity-50">
            <option value="">{!datasetId ? "Select dataset first" : loadingFiles ? "Loading…" : "Select file"}</option>
            {files.map((f) => <option key={f.id} value={f.id}>{f.filename} ({f.record_count ?? 0} records)</option>)}
          </select>
        </div>

        {/* Secondary File Dropdown (Only for Config Errors) */}
        {reportType === 'CONFIGURATION_ERRORS' && (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-foreground">Previous Week File <span className="text-destructive">*</span></label>
            <select value={secondaryFileId} onChange={(e) => setSecondaryFileId(e.target.value)} disabled={!datasetId || loadingFiles} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm disabled:opacity-50">
              <option value="">{!datasetId ? "Select dataset first" : loadingFiles ? "Loading…" : "Select previous week file"}</option>
              {files.map((f) => <option key={f.id} value={f.id}>{f.filename} ({f.record_count ?? 0} records)</option>)}
            </select>
            <p className="mt-1 text-[11px] text-muted-foreground">The chart will compare the Present Week file against this Previous Week file.</p>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">Start date</label>
          <input type="date" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">End date</label>
          <input type="date" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {canPreview && (
        <Button variant="outline" onClick={() => submit(true)} disabled={!canSubmit || !!submitting}>
          <Eye className="mr-2 h-4 w-4" /> {submitting === "preview" ? "Loading…" : "Preview"}
        </Button>
        )}
        {canGenerate && (
        <Button onClick={() => submit(false)} disabled={!canSubmit || !!submitting}>
          <FileText className="mr-2 h-4 w-4" /> {submitting === "generate" ? "Generating…" : "Generate report"}
        </Button>
        )}
      </div>
    </div>
  );
}