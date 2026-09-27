import React from "react";
import { AlertTriangle, CheckCircle2, Info, ArrowRight, Loader2, FileSpreadsheet } from "lucide-react";

// Per-file ingestion review card: detected/selected dataset type, column
// mapping editor, and specific validation issues straight from the backend.
export default function FileAnalysisCard({ analysis, catalog, busy, onTypeChange, onMappingChange }) {
  const hasType = !!analysis.dataset_type;
  const isGeneric = analysis.dataset_type === "generic";
  const usedTargets = new Set();
  if (analysis.mapping) {
    Object.entries(analysis.mapping).forEach(([src, tgt]) => {
      if (tgt && src) usedTargets.add(isGeneric ? String(tgt).trim().toLowerCase() : tgt);
    });
  }

  const confidenceLabel = {
    auto: "Auto-detected",
    selected: "Manually selected",
    dataset_template: "From dataset template"
  }[analysis.confidence_source];

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
          <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{analysis.name}</p>
          <p className="text-xs text-muted-foreground">
            {analysis.row_count} data row{analysis.row_count === 1 ? "" : "s"} · {analysis.headers?.length ?? 0} column(s)
          </p>
        </div>
        {confidenceLabel && hasType && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3 w-3" /> {confidenceLabel}
          </span>
        )}
      </div>

      {/* Dataset type selection */}
      <div className="mt-4">
        <label className="text-xs font-medium text-muted-foreground">
          Dataset type {!hasType && <span className="text-rose-500">— select the type that matches this file</span>}
        </label>
        <select
          value={analysis.dataset_type || ""}
          onChange={(e) => onTypeChange(analysis.file_id, e.target.value)}
          disabled={busy}
          className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm disabled:opacity-60"
        >
          <option value="">Select dataset type…</option>
          {catalog.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
        {analysis.detection && !analysis.detection.detected && analysis.detection.best_guess && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
            <Info className="h-3 w-3" /> Closest guess: {catalog.find((c) => c.id === analysis.detection.best_guess)?.label}
          </p>
        )}
      </div>

      {/* Mapping editor */}
      {hasType && analysis.fields && (
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-muted-foreground">Column mapping</label>
            <span className="text-[11px] text-muted-foreground">{isGeneric ? "target field names are free-form" : "unmapped columns are preserved with the source record"}</span>
          </div>
          <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
            {(analysis.headers || []).map((h) => {
              const current = analysis.mapping?.[h] ?? "";
              return (
                <div key={h} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground" title={h}>{h}</span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                  {isGeneric ? (
                    <input
                      value={current}
                      onChange={(e) => onMappingChange(analysis.file_id, h, e.target.value)}
                      disabled={busy}
                      placeholder="Target field name"
                      className="h-8 w-[45%] shrink-0 rounded-md border border-input bg-background px-2 text-xs"
                    />
                  ) : (
                    <select
                      value={current}
                      onChange={(e) => onMappingChange(analysis.file_id, h, e.target.value)}
                      disabled={busy}
                      className="h-8 w-[45%] shrink-0 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="">Do not map</option>
                      {analysis.fields.map((f) => (
                        <option
                          key={f.name}
                          value={f.name}
                          disabled={f.name !== current && usedTargets.has(f.name)}
                        >
                          {f.label}{f.required ? " *" : ""}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Issues */}
      {(analysis.errors?.length > 0 || analysis.warnings?.length > 0) && (
        <div className="mt-3 space-y-1.5">
          {(analysis.errors || []).map((e, i) => (
            <div key={i} className="flex items-start gap-1.5 rounded-md bg-rose-500/10 px-2 py-1.5 text-xs text-rose-600 dark:text-rose-400">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {e}
            </div>
          ))}
          {(analysis.warnings || []).map((w, i) => (
            <div key={i} className="flex items-start gap-1.5 rounded-md bg-amber-500/10 px-2 py-1.5 text-xs text-amber-600 dark:text-amber-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
            </div>
          ))}
        </div>
      )}

      {busy && (
        <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Analyzing…
        </div>
      )}
    </div>
  );
}