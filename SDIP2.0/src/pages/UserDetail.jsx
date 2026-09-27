const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Mail, Shield, Loader2, Trash2, KeyRound
} from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import StatusBadge from "@/components/sdip/StatusBadge";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { ROLE_LABELS, ROLE_BADGE_STYLES, userDisplayName, PERMISSIONS } from "@/lib/permissions";
import { useAuth } from "@/lib/AuthContext";

const PERM_LABELS = {
  view_dashboard: "View Dashboard", upload_data: "Upload Data", view_data: "View Data",
  manage_data: "Manage Data", view_analytics: "View Analytics", create_reports: "Create Reports",
  export_reports: "Export Reports", manage_access: "Manage Access", manage_users: "Manage Users",
  manage_integrations: "Manage Integrations", view_audit_logs: "View Audit Logs", manage_settings: "Manage Settings"
};

export default function UserDetail() {
  const { id } = useParams();
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [removing, setRemoving] = useState(false);

  const { data: user, isLoading } = useQuery({
    queryKey: ["user", id],
    queryFn: async () => {
      const list = await db.entities.User.filter({ id }, null, 1);
      return list?.[0] || null;
    }
  });

  const { data: audit } = useQuery({
    queryKey: ["user-audit", id],
    queryFn: () => db.entities.AuditLog.filter({ target_id: id }, "-created_date", 20)
  });

  const handleRemove = async () => {
    const reason = prompt(`Reason for removing ${user.email}?`, "No longer with the organization");
    if (reason === null) return;
    setRemoving(true);
    try {
      await db.functions.invoke("removeUser", { user_id: user.id, reason });
      qc.invalidateQueries(["user", id]);
      qc.invalidateQueries(["users"]);
      toast({ title: "User removed", description: "Historical record preserved." });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.response?.data?.error || err.message });
    } finally { setRemoving(false); }
  };

  if (isLoading) return <LoadingState />;
  if (!user) return <EmptyState icon={Mail} title="User not found" />;

  const status = user.data?.status || "active";
  const perms = user.role === "super_admin" ? PERMISSIONS : (user.data?.permissions || []);

  return (
    <div className="max-w-3xl space-y-6">
      <Link to="/users" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to users
      </Link>

      <PageHeader
        title={userDisplayName(user) || user.email}
        description={user.email}
        actions={currentUser?.id !== user.id && status !== "removed" ? (
          <Button variant="outline" onClick={handleRemove} disabled={removing}>
            {removing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
            Remove user
          </Button>
        ) : null}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Role</div>
          <div className="mt-2"><span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_BADGE_STYLES[user.role]}`}>{ROLE_LABELS[user.role]}</span></div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Status</div>
          <div className="mt-2"><StatusBadge status={status} /></div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Department</div>
          <div className="mt-2 text-sm font-medium text-foreground">{user.data?.department || "—"}</div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground"><Shield className="h-4 w-4" /> Permissions</h3>
        <div className="flex flex-wrap gap-2">
          {perms.length === 0 ? <span className="text-sm text-muted-foreground">No permissions assigned</span> : perms.map((p) => (
            <span key={p} className="rounded-lg bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">{PERM_LABELS[p] || p}</span>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground"><KeyRound className="h-4 w-4" /> Activity History</h3>
        {(audit || []).length === 0 ? <p className="text-sm text-muted-foreground">No recorded activity.</p> : (
          <div className="space-y-2">
            {(audit || []).map((a) => (
              <div key={a.id} className="flex items-center justify-between border-b border-border pb-2 text-sm last:border-0">
                <div>
                  <div className="font-medium text-foreground">{a.action}</div>
                  <div className="text-xs text-muted-foreground">{a.description}</div>
                </div>
                <div className="text-xs text-muted-foreground">{a.created_date ? new Date(a.created_date).toLocaleString() : "—"}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}