// @ts-nocheck
import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, UserPlus, Loader2 } from "lucide-react";

import PageHeader from "@/components/sdip/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import {
  PERMISSION_LABELS,
  PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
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

export default function AddUser() {
  const { user } = useAuth();
  const isPlatformSuperAdmin = isSuperAdmin(user);
  const navigate = useNavigate();
  const { toast } = useToast();
  const qc = useQueryClient();
  
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    username: "", // Changed from email to username
    role: "SERVICE_DESK",
  });
  
  const [permissionsOverride, setPermissionsOverride] = useState({});
  const roleOptions =
    String(user?.role || "").toLowerCase() === "super_admin"
      ? ASSIGNABLE_ROLES
      : ASSIGNABLE_ROLES.filter(({ value }) =>
          ["SENIOR_SUPPORT", "SERVICE_DESK", "AGENT"].includes(value),
        );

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

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!form.username) {
      toast({ variant: "destructive", title: "Username is required" });
      return;
    }

    setSubmitting(true);
    try {
      // Auto-append the domain if they didn't type it
      const email = form.username.includes('@') 
        ? form.username 
        : `${form.username}@secutel.co.za`;

      const payload = {
        email: email,
        firstName: form.first_name,
        lastName: form.last_name,
        role: form.role,
        permissions_override: JSON.stringify(permissionsOverride),
      };
      
      const response = await apiRequest("/api/users", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      qc.invalidateQueries({ queryKey: ["users"] });
      toast({
        title: "User created",
        description: `${email} has been added. Temporary password: ${response.data.temporaryPassword}`,
      });
      navigate("/users");
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Creation failed",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full space-y-6">
      <Link to="/users" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to users
      </Link>

      <PageHeader 
        title="Add User" 
        description="Create a new Secutel team member" 
      />

      <form onSubmit={handleSubmit} className="rounded-xl border border-border bg-card p-6 lg:p-8">
        
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          {/* Basic Details */}
          <div className="space-y-4">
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
            <div>
              <Label>Username *</Label>
              <div className="flex mt-1 rounded-lg border border-input bg-background focus-within:ring-2 focus-within:ring-ring">
                <input
                  type="text"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="firstname.lastname"
                  className="flex-1 rounded-l-lg bg-transparent px-3 py-2 text-sm focus:outline-none"
                  required
                />
                <span className="flex items-center rounded-r-lg border-l border-input bg-muted px-3 text-sm text-muted-foreground">
                  @secutel.co.za
                </span>
              </div>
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
              <p className="mt-1 text-xs text-muted-foreground">
                Base roles apply default permissions. Overrides can be applied to the right.
              </p>
            </div>
          </div>

          {/* Granular Permissions Overrides */}
          <div className="space-y-4 rounded-xl border border-border bg-muted/20 p-4 lg:p-6">
            <div>
              <h3 className="text-sm font-medium text-foreground">Granular Access Overrides</h3>
              <p className="text-xs text-muted-foreground mt-1">
                These are the user's effective permissions. Clear a box to deny a role permission or select it to grant an additional permission.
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
          <Button type="submit" disabled={submitting || !form.username}>
            {submitting ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating…</>
            ) : (
              <><UserPlus className="mr-2 h-4 w-4" /> Create User</>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}