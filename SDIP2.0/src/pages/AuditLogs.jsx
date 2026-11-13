// @ts-nocheck
import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  FileClock,
  Search,
  RefreshCw,
  User as UserIcon,
  FileText,
  Upload,
  Trash2,
} from "lucide-react";

import PageHeader from "@/components/sdip/PageHeader";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/api/apiClient";
import useTablePagination from "@/hooks/useTablePagination";
import TablePagination from "@/components/ui/table-pagination";

// Friendly label + icon for each action key we log.
const ACTION_META = {
    "auth.login": {
    label: "Signed in",
    icon: UserIcon,
    tone: "text-slate-600 dark:text-slate-400",
  },
  "report.generate": {
    label: "Report generated",
    icon: FileText,
    tone: "text-emerald-600 dark:text-emerald-400",
  },
  "report.delete": {
    label: "Report deleted",
    icon: Trash2,
    tone: "text-rose-600 dark:text-rose-400",
  },
  "data.upload": {
    label: "File uploaded",
    icon: Upload,
    tone: "text-sky-600 dark:text-sky-400",
  },
  "data.delete": {
    label: "File deleted",
    icon: Trash2,
    tone: "text-rose-600 dark:text-rose-400",
  },
  "user.create": {
    label: "User created",
    icon: UserIcon,
    tone: "text-violet-600 dark:text-violet-400",
  },
  "user.delete": {
    label: "User removed",
    icon: Trash2,
    tone: "text-rose-600 dark:text-rose-400",
  },
  "user.reinstate": {
    label: "User reinstated",
    icon: UserIcon,
    tone: "text-emerald-600 dark:text-emerald-400",
  },
  "user.role_change": {
    label: "Role changed",
    icon: UserIcon,
    tone: "text-amber-600 dark:text-amber-400",
  },
};

function metaFor(action) {
  return (
    ACTION_META[action] || {
      label: action,
      icon: FileClock,
      tone: "text-muted-foreground",
    }
  );
}

function formatDateTime(value) {
  if (!value) return "—";
  try {
    const d = new Date(value);
    return d.toLocaleString("en-ZA", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return value;
  }
}

function summarizeDetails(details) {
  if (!details || typeof details !== "object") return "";
  const parts = [];
  if (details.name) parts.push(`"${details.name}"`);
  if (details.filename) parts.push(details.filename);
  if (details.reportType) parts.push(details.reportType);
  if (details.recordCount != null)
    parts.push(`${Number(details.recordCount).toLocaleString("en-ZA")} records`);
  if (details.role) parts.push(`role: ${details.role}`);
  return parts.join(" · ");
}

export default function AuditLogs() {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const {
    data: logs,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["audit-logs"],
    queryFn: async () => {
      const res = await apiRequest("/api/audit?limit=200");
      return Array.isArray(res?.data) ? res.data : [];
    },
    refetchOnWindowFocus: false,
  });

  const allLogs = Array.isArray(logs) ? logs : [];

  // Distinct action prefixes for the filter dropdown: "report", "data", "user"
  const categories = useMemo(() => {
    const set = new Set();
    allLogs.forEach((l) => {
      const [prefix] = String(l.action || "").split(".");
      if (prefix) set.add(prefix);
    });
    return Array.from(set).sort();
  }, [allLogs]);

  const filtered = useMemo(() => {
    let list = allLogs;

    if (categoryFilter) {
      list = list.filter((l) =>
        String(l.action || "").startsWith(`${categoryFilter}.`),
      );
    }

    if (search) {
      const q = search.toLowerCase();
      list = list.filter((l) => {
        const meta = metaFor(l.action);
        const haystack = [
          l.action,
          meta.label,
          l.userEmail,
          l.userName,
          l.entityId,
          summarizeDetails(l.details),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    return list;
  }, [allLogs, categoryFilter, search]);
  const pagination = useTablePagination(filtered);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        description="Immutable record of important system actions — who did what, when, and to what"
        actions={
          <button
            onClick={() => refetch()}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-accent"
          >
            <RefreshCw
              className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actions, users, descriptions…"
            className="pl-9"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={FileClock}
          title={
            allLogs.length === 0
              ? "No audit events"
              : "No events match your filters"
          }
          description={
            allLogs.length === 0
              ? "Important actions will be recorded here as they occur."
              : "Try a different search or category."
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pagination.visibleItems.map((entry) => {
                const meta = metaFor(entry.action);
                const Icon = meta.icon;
                const summary = summarizeDetails(entry.details);
                return (
                  <tr key={entry.id} className="hover:bg-accent/30">
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Icon className={`h-4 w-4 ${meta.tone}`} />
                        <span className="font-medium text-foreground">
                          {meta.label}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      <div className="text-foreground">
                        {entry.userName || "—"}
                      </div>
                      <div className="text-xs">{entry.userEmail || ""}</div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {summary || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!isLoading && filtered.length > 0 && (
        <TablePagination
          totalItems={filtered.length}
          currentPage={pagination.currentPage}
          pageCount={pagination.pageCount}
          showAll={pagination.showAll}
          onPageChange={pagination.setPage}
          onShowAllChange={pagination.setShowAll}
        />
      )}
    </div>
  );
}