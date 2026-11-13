// @ts-nocheck
import React, { useState, useEffect } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Save, KeyRound, ShieldAlert } from "lucide-react";

import PageHeader from "@/components/sdip/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import {
  PERMISSION_LABELS,
  ROLE_DEFAULT_PERMISSIONS,
  PERMISSIONS,
  isSuperAdmin,
} from "@/lib/permissions";
import { apiRequest } from "@/api/apiClient";
import { useAuth } from "@/lib/AuthContext";

const ASSIGNABLE_ROLES = [
  { value: "ADMIN", label: "Admin" },
  { value: "SENIOR_SUPPORT", label: "Senior Tech Support" },
  { value: "SERVICE_DESK", label: "Service Desk" },
  { value: "AGENT", label: "Agent" },
  { value: "SUPER_ADMIN", label: "Super Admin" },
];

export default function UserDetail() {
  const { user: currentUser } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    role: "SERVICE_DESK",
  });
  
  const [permissionsOverride, setPermissionsOverride] = useState({});
  const isPlatformSuperAdmin = isSuperAdmin(currentUser);
  const roleOptions = isSuperAdmin(currentUser)
    ? ASSIGNABLE_ROLES
    : ASSIGNABLE_ROLES.filter(({ value }) =>
        ["SENIOR_SUPPORT", "SERVICE_DESK", "AGENT"].includes(value),
      );

  useEffect(() => {
    apiRequest(`/api/users/${id}`)
      .then((res) => {
        const u = res?.data;
        if (!u) throw new Error("User not found");
        
        setForm({
          first_name: u.firstName || "",
          last_name: u.lastName || "",
          email: u.email || "",
          role: u.role || "SERVICE_DESK",
        });

        // Parse the overrides if they exist
        if (u.permissions_override) {
          try {
            setPermissionsOverride(JSON.parse(u.permissions_override));
          } catch (e) {
            console.error("Failed to parse permissions", e);
          }
        }
      })
      .catch((err) => {
        toast({ variant: "destructive", title: "Error", description: err?.message || "Failed to load user" });
        navigate("/users");
      })
      .finally(() => setLoading(false));
  }, [id, navigate, toast]);

  const togglePermission = (key) => {
    const defaults = ROLE_DEFAULT_PERMISSIONS[form.role.toLowerCase()] || [];
    setPermissionsOverride((previous) => {
      const current = previous[key] ?? defaults.includes(key);
      const next = !current;
      const updated = { ...previous };
      if (next === defaults.includes(key)) delete updated[key];
      else updated[key] = next;
      return updated;
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/api/users/${id}/role`, {
        method: "PATCH",
        body: JSON.stringify({
          role: form.role,
          firstName: form.first_name,
          lastName: form.last_name,
          permissions_override: JSON.stringify(permissionsOverride),
        }),
      });

      qc.invalidateQueries({ queryKey: ["users"] });
      toast({ title: "User updated", description: "The user's settings have been saved." });
      navigate("/users");
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Update failed",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!confirm("Are you sure you want to reset this user's password?")) return;
    setResetting(true);
    try {
      const response = await apiRequest(`/api/users/${id}/reset-password`, { method: "POST" });
      toast({
        title: "Password reset",
        description: `Temporary password: ${response.data.temporaryPassword}`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Reset failed",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setResetting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading user…
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 max-w-5xl">
      <Link to="/users" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to users
      </Link>

      <PageHeader 
        title="Edit User" 
        description={`Manage settings for ${form.email}`} 
      />

      <form onSubmit={handleSave} className="rounded-xl border border-border bg-card p-6 lg:p-8">
        
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          {/* Basic Details */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>First name</Label>
                <Input 
                  value={form.first_name} 
                  onChange={(e) => setForm({ ...form, first_name: e.target.value })} 
                  className="mt-1" 
                />
              </div>
              <div>
                <Label>Last name</Label>
                <Input 
                  value={form.last_name} 
                  onChange={(e) => setForm({ ...form, last_name: e.target.value })} 
                  className="mt-1" 
                />
              </div>
            </div>

            <div>
              <Label>Corporate email</Label>
              <Input 
                type="email" 
                value={form.email} 
                disabled 
                className="mt-1 bg-muted text-muted-foreground" 
              />
              <p className="mt-1 text-xs text-muted-foreground">Email cannot be changed.</p>
            </div>

            <div>
              <Label>Base Role *</Label>
              <select 
                value={form.role} 
                onChange={(e) => setForm({ ...form, role: e.target.value })} 
                className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {roleOptions.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Danger Zone: Reset Password */}
            <div className="mt-8 rounded-lg border border-rose-200 bg-rose-50 p-4 dark:border-rose-500/20 dark:bg-rose-500/5">
              <h4 className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-400">
                <ShieldAlert className="h-4 w-4" /> Reset Password
              </h4>
              <p className="mt-1 text-xs text-rose-700/80 dark:text-rose-400/80">
                This generates a one-time temporary password that the user must change at their next login.
              </p>
              <Button 
                type="button" 
                variant="destructive" 
                size="sm" 
                className="mt-3"
                onClick={handleResetPassword}
                disabled={resetting}
              >
                {resetting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
                Reset Password
              </Button>
            </div>
          </div>

          {/* Granular Permissions Overrides */}
          <div className="space-y-4 rounded-xl border border-border bg-muted/20 p-4 lg:p-6">
            <div>
              <h3 className="text-sm font-medium text-foreground">Granular Access Overrides</h3>
              <p className="text-xs text-muted-foreground mt-1">
                These are effective permissions. Changing a box grants or denies that permission.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(PERMISSION_LABELS).map(([key, label]) => (
                <label key={key} className="flex items-start gap-2 text-sm text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      form.role === "SUPER_ADMIN" ||
                      (permissionsOverride[key] ??
                        (ROLE_DEFAULT_PERMISSIONS[form.role.toLowerCase()] || []).includes(key))
                    }
                    disabled={
                      form.role === "SUPER_ADMIN" ||
                      (!isPlatformSuperAdmin &&
                        [PERMISSIONS.MANAGE_USERS, PERMISSIONS.MANAGE_SETTINGS].includes(key))
                    }
                    onChange={() => togglePermission(key)}
                    className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary"
                  />
                  <span className="leading-tight">{label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-8 flex justify-end gap-3 border-t border-border pt-6">
          <Button type="button" variant="outline" onClick={() => navigate("/users")}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</>
            ) : (
              <><Save className="mr-2 h-4 w-4" /> Save Changes</>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}