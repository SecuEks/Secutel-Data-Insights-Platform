const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import React, { useState, useMemo } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Search, Trash2, Eye, FileSpreadsheet, FileJson, FileText } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import StatusBadge from "@/components/sdip/StatusBadge";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { hasPermission, userDisplayName } from "@/lib/permissions";
import { useAuth } from "@/lib/AuthContext";

function fileIcon(type) {
  if (type === "json") return FileJson;
  if (type === "csv") return FileText;
  return FileSpreadsheet;
}

export default function DataLibrary() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 12;

  const { data, isLoading } = useQuery({
    queryKey: ["data-files", search, statusFilter, page],
    queryFn: () => db.entities.DataFile.list("-created_date", pageSize, page * pageSize)
  });

  const canManage = hasPermission(user, "manage_data");

  const filtered = useMemo(() => {
    let list = data || [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((f) => f.name?.toLowerCase().includes(q) || f.dataset_name?.toLowerCase().includes(q));
    }
    if (statusFilter) list = list.filter((f) => f.status === statusFilter);
    return list;
  }, [data, search, statusFilter]);

  const handleDelete = async (file) => {
    if (!confirm(`Remove "${file.name}" from the library? The source file metadata will be archived.`)) return;
    try {
      await db.entities.DataFile.update(file.id, { data: { status: "archived" } });
      qc.invalidateQueries(["data-files"]);
      toast({ title: "File archived" });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Library"
        description="Centralized registry of all ingested source files and their processing status"
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search files or datasets…" className="pl-9" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-lg border border-input bg-background px-3 text-sm">
          <option value="">All statuses</option>
          {["uploaded", "validating", "processing", "processed", "failed", "archived"].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {isLoading ? <LoadingState /> : filtered.length === 0 ? (
        <EmptyState icon={Database} title="No files in the library" description="Upload data files to populate the library." />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3 font-medium">File</th>
                <th className="px-4 py-3 font-medium">Dataset</th>
                <th className="px-4 py-3 font-medium">Size</th>
                <th className="px-4 py-3 font-medium">Records</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Uploaded</th>
                {canManage && <th className="px-4 py-3 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((f) => {
                const Icon = fileIcon(f.file_type);
                return (
                  <tr key={f.id} className="hover:bg-accent/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted"><Icon className="h-4 w-4 text-muted-foreground" /></div>
                        <span className="font-medium text-foreground">{f.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{f.dataset_name || "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{f.file_size ? `${(f.file_size / 1024).toFixed(1)} KB` : "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{f.record_count || 0}</td>
                    <td className="px-4 py-3"><StatusBadge status={f.status} /></td>
                    <td className="px-4 py-3 text-muted-foreground">{f.created_date ? new Date(f.created_date).toLocaleDateString() : "—"}</td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => handleDelete(f)} className="rounded p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>Page {page + 1}</span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Button variant="outline" size="sm" disabled={(data || []).length < pageSize} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      </div>
    </div>
  );
}