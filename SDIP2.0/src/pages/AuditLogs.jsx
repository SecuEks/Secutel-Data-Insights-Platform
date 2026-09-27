const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import React, { useState, useMemo } from "react";

import { useQuery } from "@tanstack/react-query";
import { ScrollText, Search } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Input } from "@/components/ui/input";

const ACTION_GROUPS = {
  "user.": { label: "User", color: "text-blue-600 dark:text-blue-400" },
  "data.": { label: "Data", color: "text-violet-600 dark:text-violet-400" },
  "report.": { label: "Report", color: "text-emerald-600 dark:text-emerald-400" },
  "integration.": { label: "Integration", color: "text-amber-600 dark:text-amber-400" },
  "security.": { label: "Security", color: "text-rose-600 dark:text-rose-400" }
};

function actionColor(action) {
  const group = Object.keys(ACTION_GROUPS).find((g) => action?.startsWith(g));
  return group ? ACTION_GROUPS[group].color : "text-muted-foreground";
}

export default function AuditLogs() {
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 25;

  const { data, isLoading } = useQuery({
    queryKey: ["audit-logs", page],
    queryFn: () => db.entities.AuditLog.list("-created_date", pageSize, page * pageSize)
  });

  const filtered = useMemo(() => {
    let list = data || [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((a) => (a.action || "").toLowerCase().includes(q) || (a.description || "").toLowerCase().includes(q) || (a.actor_name || "").toLowerCase().includes(q));
    }
    if (actionFilter) list = list.filter((a) => a.action?.startsWith(actionFilter));
    return list;
  }, [data, search, actionFilter]);

  return (
    <div className="space-y-6">
      <PageHeader title="Audit Logs" description="Immutable record of important system actions — who did what, when, and to what" />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search actions, users, descriptions…" className="pl-9" />
        </div>
        <select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} className="h-9 rounded-lg border border-input bg-background px-3 text-sm">
          <option value="">All categories</option>
          <option value="user.">User</option>
          <option value="data.">Data</option>
          <option value="report.">Report</option>
          <option value="integration.">Integration</option>
          <option value="security.">Security</option>
        </select>
      </div>

      {isLoading ? <LoadingState /> : filtered.length === 0 ? (
        <EmptyState icon={ScrollText} title="No audit events" description="Important actions will be recorded here as they occur." />
      ) : (
        <div className="space-y-2">
          {filtered.map((a) => (
            <div key={a.id} className="flex items-start gap-3 rounded-lg border border-border bg-card p-3.5">
              <div className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${a.result === "failure" ? "bg-rose-500" : a.result === "warning" ? "bg-amber-500" : "bg-emerald-500"}`} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-sm font-medium ${actionColor(a.action)}`}>{a.action}</span>
                  <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">{a.result}</span>
                </div>
                <p className="mt-0.5 text-sm text-foreground">{a.description}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  <span>by {a.actor_name || "system"}</span>
                  {a.actor_email && <span>· {a.actor_email}</span>}
                  {a.target_label && <span>· target: {a.target_label}</span>}
                  <span>· {a.created_date ? new Date(a.created_date).toLocaleString() : "—"}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>Page {page + 1}</span>
        <div className="flex gap-2">
          <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50">Previous</button>
          <button disabled={(data || []).length < pageSize} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50">Next</button>
        </div>
      </div>
    </div>
  );
}