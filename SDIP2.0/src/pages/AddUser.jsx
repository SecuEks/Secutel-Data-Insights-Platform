const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, UserPlus, Loader2, ShieldCheck, Mail } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { PERMISSIONS, ROLE_DEFAULT_PERMISSIONS } from "@/lib/permissions";

const PERM_LABELS = {
  view_dashboard: "View Dashboard",
  upload_data: "Upload Data",
  view_data: "View Data",
  manage_data: "Manage Data",
  view_analytics: "View Analytics",
  create_reports: "Create Reports",
  export_reports: "Export Reports",
  manage_access: "Manage Access",
  manage_users: "Manage Users",
  manage_integrations: "Manage Integrations",
  view_audit_logs: "View Audit Logs",
  manage_settings: "Manage Settings"
};

export default function AddUser() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    first_name: "", last_name: "", email: "", role: "agent",
    department: "", permissions: ROLE_DEFAULT_PERMISSIONS.agent
  });

  const togglePerm = (perm) => {
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(perm)
        ? f.permissions.filter((p) => p !== perm)
        : [...f.permissions, perm]
    }));
  };

  const handleRoleChange = (role) => {
    setForm((f) => ({ ...f, role, permissions: ROLE_DEFAULT_PERMISSIONS[role] }));
  };

  const handleSubmit = async () => {
    if (!form.email || !form.role) return;
    setSubmitting(true);
    try {
      await db.functions.invoke("inviteUser", form);
      qc.invalidateQueries(["users"]);
      qc.invalidateQueries(["invitations"]);
      toast({ title: "Invitation sent", description: `${form.email} has been invited as ${form.role}.` });
      navigate("/users");
    } catch (err) {
      toast({ variant: "destructive", title: "Invitation failed", description: err.response?.data?.error || err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <Link to="/users" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to users
      </Link>

      <PageHeader title="Add User" description="Invite a new Secutel team member — only @secutel.co.za addresses are accepted" />

      <div className="rounded-xl border border-border bg-card p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div><Label>First name</Label><Input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} className="mt-1" /></div>
          <div><Label>Last name</Label><Input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} className="mt-1" /></div>
        </div>
        <div className="mt-4">
          <Label>Corporate email *</Label>
          <div className="relative mt-1">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="firstname.lastname@secutel.co.za" className="pl-9" />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Only @secutel.co.za domain addresses are permitted.</p>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label>Role *</Label>
            <select value={form.role} onChange={(e) => handleRoleChange(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm">
              <option value="agent">Agent</option>
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </div>
          <div><Label>Department</Label><Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="mt-1" /></div>
        </div>

        <div className="mt-6">
          <Label>Permissions</Label>
          <p className="mb-3 text-xs text-muted-foreground">
            {form.role === "super_admin" ? "Super Admin has unrestricted access to all permissions." : "Granular permissions under the selected role."}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PERMISSIONS.map((p) => (
              <label key={p} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer transition-colors ${
                form.permissions.includes(p)
                  ? "border-primary bg-primary/5 text-foreground"
                  : "border-border text-muted-foreground"
              }`}>
                <input
                  type="checkbox"
                  checked={form.permissions.includes(p)}
                  onChange={() => togglePerm(p)}
                  disabled={form.role === "super_admin"}
                  className="h-4 w-4 rounded"
                />
                {PERM_LABELS[p]}
              </label>
            ))}
          </div>
        </div>

        <div className="mt-6 flex items-center gap-2 rounded-lg bg-blue-50 px-4 py-3 text-xs text-blue-700 dark:bg-blue-500/10 dark:text-blue-400">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          A secure invitation link will be emailed to the user. The account activates after corporate authentication and OTP verification.
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={() => navigate("/users")}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={submitting || !form.email}>
            {submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending invite…</> : <><UserPlus className="mr-2 h-4 w-4" /> Send Invitation</>}
          </Button>
        </div>
      </div>
    </div>
  );
}