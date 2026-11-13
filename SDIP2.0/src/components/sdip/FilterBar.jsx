import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

// ---------------------------------------------------------------------------
// SearchableSelect — custom combobox used when a filter has many options.
// ---------------------------------------------------------------------------

function SearchableSelect({
  label,
  value,
  options,
  onChange,
  valueLabel,
  searchableThreshold = 15,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const renderLabel = (opt) => {
    if (opt === undefined || opt === null) return "";
    if (!valueLabel) return String(opt);
    if (typeof valueLabel === "function") return valueLabel(opt);
    if (typeof valueLabel === "object") return valueLabel[opt] ?? String(opt);
    return String(opt);
  };

  const filtered = useMemo(() => {
    if (!query.trim()) return options;
    const q = query.trim().toLowerCase();
    return options.filter((opt) =>
      renderLabel(opt).toLowerCase().includes(q),
    );
  }, [query, options, valueLabel]);

  // Close on outside click
  useEffect(() => {
    function onClickOutside(e) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target)
      ) {
        setOpen(false);
        setQuery("");
      }
    }
    if (open) {
      document.addEventListener("mousedown", onClickOutside);
      return () =>
        document.removeEventListener("mousedown", onClickOutside);
    }
  }, [open]);

  // Focus the input when the panel opens
  useEffect(() => {
    if (open && inputRef.current) {
      inputRef.current.focus();
    }
  }, [open]);

  const handleSelect = (opt) => {
    onChange(opt || "");
    setOpen(false);
    setQuery("");
    setHighlighted(0);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      setOpen(false);
      setQuery("");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[highlighted] !== undefined) {
        handleSelect(filtered[highlighted]);
      }
    }
  };

  const displayValue = value ? renderLabel(value) : `All ${label}`;

  return (
    <div ref={containerRef} className="relative min-w-[140px] flex-1">
      <label className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-left text-sm text-foreground outline-none focus:border-ring focus:ring-1 focus:ring-ring"
      >
        <span className="truncate">{displayValue}</span>
        <ChevronDown className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-full rounded-lg border border-border bg-popover shadow-lg">
          <div className="relative border-b border-border p-2">
            <Search className="absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlighted(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder={`Search ${label.toLowerCase()}…`}
              className="h-8 w-full rounded-md border border-input bg-background pl-8 pr-8 text-sm text-foreground outline-none focus:border-ring"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setHighlighted(0);
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <ul className="max-h-72 overflow-y-auto py-1 text-sm">
            <li>
              <button
                type="button"
                onClick={() => handleSelect("")}
                className="block w-full px-3 py-1.5 text-left text-muted-foreground hover:bg-accent"
              >
                All {label}
              </button>
            </li>
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-xs text-muted-foreground">
                No matches for "{query}"
              </li>
            )}
            {filtered.map((opt, i) => (
              <li key={String(opt)}>
                <button
                  type="button"
                  onMouseEnter={() => setHighlighted(i)}
                  onClick={() => handleSelect(opt)}
                  className={`block w-full px-3 py-1.5 text-left text-foreground ${
                    i === highlighted ? "bg-accent" : "hover:bg-accent"
                  }`}
                >
                  {renderLabel(opt)}
                </button>
              </li>
            ))}
          </ul>

          {filtered.length > 0 && (
            <div className="border-t border-border px-3 py-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
              {filtered.length} of {options.length}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// FilterBar
//
// Renders a row of filters. Uses a plain <select> for short option lists and
// the searchable combobox for long ones (>= searchableThreshold).
// ---------------------------------------------------------------------------

export default function FilterBar({ filters, values, onChange, onReset }) {
  if (!filters || filters.length === 0) return null;

  const renderLabel = (filter, opt) => {
    const v = filter.valueLabel;
    if (!v) return String(opt);
    if (typeof v === "function") return v(opt);
    if (typeof v === "object") return v[opt] ?? String(opt);
    return String(opt);
  };

  return (
    <div className="flex flex-wrap items-end gap-3">
      {filters.map((f) => {
        const optionCount = (f.options || []).length;
        const useSearchable =
          f.searchable && optionCount > (f.searchableThreshold || 15);

        if (useSearchable) {
          return (
            <SearchableSelect
              key={f.key}
              label={f.label}
              value={values[f.key] || ""}
              options={f.options || []}
              onChange={(v) => onChange(f.key, v)}
              valueLabel={f.valueLabel}
              searchableThreshold={f.searchableThreshold}
            />
          );
        }

        return (
          <div key={f.key} className="min-w-[140px] flex-1">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {f.label}
            </label>
            <select
              value={values[f.key] || ""}
              onChange={(e) => onChange(f.key, e.target.value)}
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus:border-ring focus:ring-1 focus:ring-ring"
            >
              <option value="">All {f.label}</option>
              {(f.options || []).map((opt) => (
                <option key={String(opt)} value={String(opt)}>
                  {renderLabel(f, opt)}
                </option>
              ))}
            </select>
          </div>
        );
      })}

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