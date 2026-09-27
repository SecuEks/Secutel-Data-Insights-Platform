const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import React, { useState, useMemo } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserCog, Search, Shield, Loader2 } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import StatusBadge from "@/components/sdip/StatusBadge";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { ROLE_LABELS, ROLE_BADGE_STYLES, userDisplayName, PERMISSIONS } from "@/lib/permissions";
import { useAuth } from "@/lib/AuthContext";

const PERM_LABELS = {
  view_dashboard: "Dashboard", upload_data: "Upload", view_data: "View Data",
  manage_data: "Manage Data", view_analytics: "Analytics", create_reports: "Reports",
  export_reports: "Export", manage_access: "Manage Access", manage_users: "Users",
  manage_integrations: "Integrations", view_audit_logs: "Audit Logs", manage_settings: "Settings"
};

export default function AccessManagement() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const { data: users, isLoading } = useQuery({
    queryKey: ["users"],
    queryFn: () => db.entities.User.list("-created_date", 100)
  });

  // Admins may only manage Agents (enforced server-side too).
  const canEdit = (u) => currentUser?.role === "super_admin"
    ? u.role !== "super_admin" || u.id !== currentUser?.id
    : u.role === "agent";

  const filtered = useMemo(() => {
    let list = (users || []).filter((u) => u.role === "agent" || (currentUser?.role === "super_admin" && u.role !== "super_admin"));
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((u) => (u.email || "").toLowerCase().includes(q) || userDisplayName(u).toLowerCase().includes(q));
    }
    return list;
  }, [users, search, currentUser]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await db.functions.invoke("updateUserRole", {
        user_id: editing.id,
        permissions: editing.perms
      });
      qc.invalidateQueries(["users"]);
      setEditing(null);
      toast({ title: "Permissions updated" });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.response?.data?.error || err.message });
    } finally { setSaving(false); }
  };

  const startEdit = (u) => {
    const perms = u.role === "super_admin" ? PERMISSIONS : (u.data?.permissions || []);
    setEditing({ id: u.id, email: u.email, name: userDisplayName(u), role: u.role, perms });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Access Management"
        description="Grant or revoke granular permissions for users within your authority"
      />

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search users…" className="pl-9" />
      </div>

      {isLoading ? <LoadingState /> : filtered.length === 0 ? (
        <EmptyState icon={UserCog} title="No users to manage" description="Users you can manage will appear here." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((u) => {
            const perms = u.role === "super_admin" ? PERMISSIONS : (u.data?.permissions || []);
            return (
              <div key={u.id} className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-medium text-foreground">{userDisplayName(u) || u.email}</div>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                  </div>
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_BADGE_STYLES[u.role]}`}>{ROLE_LABELS[u.role]}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {perms.length === 0 ? <span className="text-xs text-muted-foreground">No permissions</span> : perms.map((p) => (
                    <span key={p} className="rounded bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">{PERM_LABELS[p] || p}</span>
                  ))}
                </div>
                {canEdit(u) && (
                  <Button variant="outline" size="sm" className="mt-4" onClick={() => startEdit(u)}>
                    <Shield className="mr-1.5 h-3.5 w-3.5" /> Edit permissions
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditing(null)}>
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-foreground">Edit permissions — {editing.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{editing.email} · {ROLE_LABELS[editing.role]}</p>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PERMISSIONS.map((p) => (
                <label key={p} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer ${
                  editing.perms.includes(p) ? "border-primary bg-primary/5" : "border-border"
                }`}>
                  <input
                    type="checkbox"
                    checked={editing.perms.includes(p)}
                    onChange={() => setEditing((e) => ({
                      ...e,
                      perms: e.perms.includes(p) ? e.perms.filter((x) => x !== p) : [...e.perms, p]
                    }))}
                    className="h-4 w-4 rounded"
                  />
                  {PERM_LABELS[p]}
                </label>
              ))}
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save permissions
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}