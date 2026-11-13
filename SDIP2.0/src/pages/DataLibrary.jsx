// // @ts-nocheck
// import React, { useMemo, useState } from "react";
// import { useQuery, useQueryClient } from "@tanstack/react-query";
// import {
//   Database,
//   Search,
//   Trash2,
//   FileSpreadsheet,
//   FileJson,
//   FileText,
//   RefreshCw,
//   AlertTriangle,
// } from "lucide-react";

// import PageHeader from "@/components/sdip/PageHeader";
// import StatusBadge from "@/components/sdip/StatusBadge";
// import { LoadingState, EmptyState } from "@/components/sdip/States";
// import { Input } from "@/components/ui/input";
// import { Button } from "@/components/ui/button";
// import { useToast } from "@/components/ui/use-toast";
// import {
//   Tooltip,
//   TooltipContent,
//   TooltipProvider,
//   TooltipTrigger,
// } from "@/components/ui/tooltip";
// import { hasPermission } from "@/lib/permissions";
// import { useAuth } from "@/lib/AuthContext";
// import { apiRequest } from "@/api/apiClient";

// function fileIcon(type) {
//   const t = String(type ?? "").toLowerCase();
//   if (t === "json") return FileJson;
//   if (t === "csv") return FileText;
//   return FileSpreadsheet;
// }

// function formatBytes(bytes) {
//   if (!bytes || bytes < 1) return "—";
//   if (bytes < 1024) return `${bytes} B`;
//   if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
//   return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
// }

// function formatDate(value) {
//   if (!value) return "—";
//   try {
//     return new Date(value).toLocaleDateString("en-ZA", {
//       day: "2-digit",
//       month: "short",
//       year: "numeric",
//     });
//   } catch {
//     return "—";
//   }
// }

// export default function DataLibrary() {
//   const { user } = useAuth();
//   const { toast } = useToast();
//   const qc = useQueryClient();

//   const [search, setSearch] = useState("");
//   const [statusFilter, setStatusFilter] = useState("");
//   const [page, setPage] = useState(0);
//   const pageSize = 12;
//   const [deletingId, setDeletingId] = useState(null);

//   const { data: files, isLoading, isFetching } = useQuery({
//     queryKey: ["data-files"],
//     queryFn: async () => {
//       const res = await apiRequest("/api/data/files");
//       return Array.isArray(res?.data) ? res.data : [];
//     },
//     refetchOnWindowFocus: false,
//   });

//   const canManage =
//     hasPermission(user, "manage_data") ||
//     hasPermission(user, "delete_data") ||
//     user?.role === "SUPER_ADMIN";

//   const filtered = useMemo(() => {
//     let list = Array.isArray(files) ? files : [];
//     if (search) {
//       const q = search.toLowerCase();
//       list = list.filter(
//         (f) =>
//           (f.filename || "").toLowerCase().includes(q) ||
//           (f.dataset_name || "").toLowerCase().includes(q),
//       );
//     }
//     if (statusFilter) {
//       const target = statusFilter.toLowerCase();
//       list = list.filter(
//         (f) => (f.status || "").toLowerCase() === target,
//       );
//     }
//     return list;
//   }, [files, search, statusFilter]);

//   const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
//   const safePage = Math.min(page, totalPages - 1);

//   const paged = useMemo(() => {
//     const start = safePage * pageSize;
//     return filtered.slice(start, start + pageSize);
//   }, [filtered, safePage]);

//   const statuses = useMemo(() => {
//     const set = new Set();
//     (files || []).forEach((f) => {
//       if (f.status) set.add(String(f.status).toLowerCase());
//     });
//     return Array.from(set).sort();
//   }, [files]);

//   const handleDelete = async (file) => {
//     const count = file.record_count ?? 0;
//     const confirmed = confirm(
//       `Delete "${file.filename}"?\n\n` +
//         `This removes the file and ${count.toLocaleString("en-ZA")} ingested record(s). ` +
//         `Reports that reference this file will fail to rebuild.\n\n` +
//         `This cannot be undone.`,
//     );
//     if (!confirmed) return;

//     setDeletingId(file.id);
//     try {
//       await apiRequest(`/api/data/files/${file.id}`, {
//         method: "DELETE",
//       });
//       qc.invalidateQueries({ queryKey: ["data-files"] });
//       qc.invalidateQueries({ queryKey: ["datasets"] });
//       qc.invalidateQueries({ queryKey: ["reports"] });
//       toast({
//         title: "File deleted",
//         description: `${file.filename} and its records were removed.`,
//       });
//     } catch (err) {
//       toast({
//         variant: "destructive",
//         title: "Delete failed",
//         description: err?.message || "Could not delete the file",
//       });
//     } finally {
//       setDeletingId(null);
//     }
//   };

//   const handleRefresh = () => {
//     qc.invalidateQueries({ queryKey: ["data-files"] });
//   };

//   return (
//     <TooltipProvider>
//       <div className="space-y-6">
//         <PageHeader
//           title="Data Library"
//           description="Centralized registry of all ingested source files and their processing status"
//           actions={
//             <button
//               onClick={handleRefresh}
//               className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-accent"
//             >
//               <RefreshCw
//                 className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
//               />
//               Refresh
//             </button>
//           }
//         />

//         <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
//           <div className="relative flex-1">
//             <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
//             <Input
//               value={search}
//               onChange={(e) => {
//                 setSearch(e.target.value);
//                 setPage(0);
//               }}
//               placeholder="Search files or datasets…"
//               className="pl-9"
//             />
//           </div>
//           <select
//             value={statusFilter}
//             onChange={(e) => {
//               setStatusFilter(e.target.value);
//               setPage(0);
//             }}
//             className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
//           >
//             <option value="">All statuses</option>
//             {statuses.map((s) => (
//               <option key={s} value={s}>
//                 {s}
//               </option>
//             ))}
//           </select>
//         </div>

//         {isLoading ? (
//           <LoadingState />
//         ) : filtered.length === 0 ? (
//           <EmptyState
//             icon={Database}
//             title={
//               (files || []).length === 0
//                 ? "No files in the library"
//                 : "No files match your filters"
//             }
//             description={
//               (files || []).length === 0
//                 ? "Upload data files to populate the library."
//                 : "Try a different search or status filter."
//             }
//           />
//         ) : (
//           <div className="overflow-hidden rounded-xl border border-border">
//             <table className="w-full text-sm">
//               <thead className="bg-muted/50">
//                 <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
//                   <th className="px-4 py-3 font-medium">File</th>
//                   <th className="px-4 py-3 font-medium">Dataset</th>
//                   <th className="px-4 py-3 font-medium">Size</th>
//                   <th className="px-4 py-3 font-medium">Records</th>
//                   <th className="px-4 py-3 font-medium">Status</th>
//                   <th className="px-4 py-3 font-medium">Uploaded</th>
//                   {canManage && (
//                     <th className="px-4 py-3 text-right font-medium">
//                       Actions
//                     </th>
//                   )}
//                 </tr>
//               </thead>
//               <tbody className="divide-y divide-border">
//                 {paged.map((f) => {
//                   const Icon = fileIcon(f.file_type);
                  
//                   // Parse warnings if they exist
//                   let warnings = [];
//                   if (f.warnings) {
//                     try {
//                       warnings = JSON.parse(f.warnings);
//                     } catch (e) {
//                       // ignore
//                     }
//                   }

//                   return (
//                     <tr key={f.id} className="hover:bg-accent/30">
//                       <td className="px-4 py-3">
//                         <div className="flex items-center gap-2.5">
//                           <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted">
//                             <Icon className="h-4 w-4 text-muted-foreground" />
//                           </div>
//                           <div className="flex items-center gap-2">
//                             <span className="font-medium text-foreground">
//                               {f.filename}
//                             </span>
                            
//                             {/* Warnings Indicator */}
//                             {warnings.length > 0 && (
//                               <Tooltip>
//                                 <TooltipTrigger asChild>
//                                   <button className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-100 text-amber-600 hover:bg-amber-200 dark:bg-amber-500/20 dark:text-amber-400">
//                                     <AlertTriangle className="h-3 w-3" />
//                                   </button>
//                                 </TooltipTrigger>
//                                 <TooltipContent side="right" className="max-w-xs p-3 bg-card border-border">
//                                   <div className="space-y-1">
//                                     <p className="font-semibold text-foreground mb-1">Ingestion Warnings</p>
//                                     <ul className="list-disc pl-4 space-y-1 text-xs text-muted-foreground">
//                                       {warnings.map((w, i) => (
//                                         <li key={i}>{w}</li>
//                                       ))}
//                                     </ul>
//                                   </div>
//                                 </TooltipContent>
//                               </Tooltip>
//                             )}
//                           </div>
//                         </div>
//                       </td>
//                       <td className="px-4 py-3 text-muted-foreground">
//                         {f.dataset_name || "—"}
//                       </td>
//                       <td className="px-4 py-3 text-muted-foreground">
//                         {formatBytes(f.file_size)}
//                       </td>
//                       <td className="px-4 py-3 text-muted-foreground">
//                         {(f.record_count ?? 0).toLocaleString("en-ZA")}
//                       </td>
//                       <td className="px-4 py-3">
//                         <StatusBadge status={f.status} />
//                       </td>
//                       <td className="px-4 py-3 text-muted-foreground">
//                         {formatDate(f.uploaded_at)}
//                       </td>
//                       {canManage && (
//                         <td className="px-4 py-3 text-right">
//                           <button
//                             onClick={() => handleDelete(f)}
//                             disabled={deletingId === f.id}
//                             className="rounded p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-rose-500/10"
//                             title="Delete file and its records"
//                           >
//                             <Trash2 className="h-4 w-4" />
//                           </button>
//                         </td>
//                       )}
//                     </tr>
//                   );
//                 })}
//               </tbody>
//             </table>
//           </div>
//         )}

//         <div className="flex items-center justify-between text-sm text-muted-foreground">
//           <span>
//             {filtered.length === 0
//               ? "No files"
//               : `Showing ${safePage * pageSize + 1}–${Math.min(
//                   (safePage + 1) * pageSize,
//                   filtered.length,
//                 )} of ${filtered.length}`}
//           </span>
//           <div className="flex gap-2">
//             <Button
//               variant="outline"
//               size="sm"
//               disabled={safePage === 0}
//               onClick={() => setPage(safePage - 1)}
//             >
//               Previous
//             </Button>
//             <Button
//               variant="outline"
//               size="sm"
//               disabled={safePage >= totalPages - 1}
//               onClick={() => setPage(safePage + 1)}
//             >
//               Next
//             </Button>
//           </div>
//         </div>
//       </div>
//     </TooltipProvider>
//   );
// }

// @ts-nocheck
import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Search, Trash2, FileSpreadsheet, FileJson, FileText, RefreshCw, Lock } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import StatusBadge from "@/components/sdip/StatusBadge";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/use-toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { hasPermission } from "@/lib/permissions";
import { useAuth } from "@/lib/AuthContext";
import { apiRequest } from "@/api/apiClient";
import useTablePagination from "@/hooks/useTablePagination";
import TablePagination from "@/components/ui/table-pagination";

function fileIcon(type) {
  const t = String(type ?? "").toLowerCase();
  if (t === "json") return FileJson;
  if (t === "csv") return FileText;
  return FileSpreadsheet;
}

function formatBytes(bytes) {
  if (!bytes || bytes < 1) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });
  } catch { return "—"; }
}

function minutesUntil(value) {
  if (!value) return null;
  const diff = new Date(value).getTime() - Date.now();
  if (diff <= 0) return null;
  return Math.ceil(diff / 60000);
}

export default function DataLibrary() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  const { data: files, isLoading, isFetching } = useQuery({
    queryKey: ["data-files"],
    queryFn: async () => {
      const res = await apiRequest("/api/data/files");
      return Array.isArray(res?.data) ? res.data : [];
    },
    refetchOnWindowFocus: false,
  });

  const canManage =
    hasPermission(user, "delete_data") ||
    user?.role === "SUPER_ADMIN";

  const filtered = useMemo(() => {
    let list = Array.isArray(files) ? files : [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(f =>
        (f.filename || "").toLowerCase().includes(q) ||
        (f.dataset_name || "").toLowerCase().includes(q)
      );
    }
    return list;
  }, [files, search]);
  const pagination = useTablePagination(filtered);

  const handleDelete = async (file) => {
    const confirmed = confirm(
      `Delete "${file.filename}"?\n\nThis removes the file and ${(file.record_count ?? 0).toLocaleString("en-ZA")} records. This cannot be undone.`
    );
    if (!confirmed) return;
    setDeletingId(file.id);
    try {
      await apiRequest(`/api/data/files/${file.id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["data-files"] });
      qc.invalidateQueries({ queryKey: ["datasets"] });
      qc.invalidateQueries({ queryKey: ["reports"] });
      toast({ title: "File deleted" });
    } catch (err) {
      toast({ variant: "destructive", title: "Delete failed", description: err?.message });
    } finally {
      setDeletingId(null);
    }
  };

  if (isLoading) return <LoadingState />;

  return (
    <TooltipProvider>
      <div className="space-y-6">
        <PageHeader
          title="Data Library"
          description="Files you upload are private to you for 30 minutes before becoming visible to the team."
          actions={
            <button
              onClick={() => qc.invalidateQueries({ queryKey: ["data-files"] })}
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-accent"
            >
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Refresh
            </button>
          }
        />

        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files or datasets…"
            className="pl-9"
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Database}
            title={(files || []).length === 0 ? "No files visible to you" : "No files match"}
            description={(files || []).length === 0 ? "Upload a file or wait 30 minutes for others to become visible." : "Try a different search."}
          />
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
                  <th className="px-4 py-3 font-medium">Owner</th>
                  <th className="px-4 py-3 font-medium">Uploaded</th>
                  {canManage && <th className="px-4 py-3 text-right font-medium">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pagination.visibleItems.map((f) => {
                  const Icon = fileIcon(f.file_type);
                  const mine = f.uploaded_by_id === user?.id;
                  const minsLeft = mine ? minutesUntil(f.visible_at) : null;
                  const isPrivate = mine && minsLeft !== null;

                  let warnings = [];
                  if (f.warnings) {
                    try { warnings = JSON.parse(f.warnings); } catch { /* ignore */ }
                  }

                  return (
                    <tr key={f.id} className="hover:bg-accent/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted">
                            <Icon className="h-4 w-4 text-muted-foreground" />
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-foreground">{f.filename}</span>
                            {isPrivate && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                                <Lock className="h-2.5 w-2.5" />
                                Private · {minsLeft}m
                              </span>
                            )}
                            {/*  */}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{f.dataset_name || "—"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{formatBytes(f.file_size)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{(f.record_count ?? 0).toLocaleString("en-ZA")}</td>
                      <td className="px-4 py-3"><StatusBadge status={f.status} /></td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {mine ? <span className="font-medium text-foreground">You</span> : (f.uploaded_by_email || "—")}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{formatDate(f.uploaded_at)}</td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => handleDelete(f)}
                            disabled={deletingId === f.id}
                            className="rounded p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-rose-500/10"
                            title="Delete file"
                          >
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
        {filtered.length > 0 && (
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
    </TooltipProvider>
  );
}