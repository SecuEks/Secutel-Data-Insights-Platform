import React from "react";
import { cn } from "@/lib/utils";

// Lightweight, dependency-free filter bar used across dashboard / analytics / lists.
export default function FilterBar({ filters, values, onChange, onReset }) {
  if (!filters || filters.length === 0) return null;
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
      {filters.map((f) => (
        <div key={f.key} className="min-w-[140px] flex-1">
          <label className="mb-1 block text-xs font-medium text-muted-foreground">{f.label}</label>
          <select
            value={values[f.key] || ""}
            onChange={(e) => onChange(f.key, e.target.value)}
            className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus:border-ring focus:ring-1 focus:ring-ring"
          >
            <option value="">All {f.label}</option>
            {(f.options || []).map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </div>
      ))}
      {onReset && (
        <button
          onClick={onReset}
          className="h-9 rounded-lg border border-border px-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          Reset
        </button>
      )}
    </div>
  );
}