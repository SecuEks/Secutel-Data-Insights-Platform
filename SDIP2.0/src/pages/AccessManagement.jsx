// @ts-nocheck
import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserCog, Search, Shield, Loader2 } from "lucide-react";

import PageHeader from "@/components/sdip/PageHeader";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import {
  PERMISSIONS,
  PERMISSION_LABELS,
  ROLE_DEFAULT_PERMISSIONS,
  getPermissions,
  getRoleLabel,
  getRoleBadgeStyle,
  userDisplayName,
  hasPermission,
} from "@/lib/permissions";
import { useAuth } from "@/lib/AuthContext";
import { apiRequest } from "@/api/apiClient";

// Every permission the app knows about, as an array — safe for .map()
const ALL_PERMISSIONS = Object.values(PERMISSIONS);

const ASSIGNABLE_ROLES = [
  { value: "SUPER_ADMIN", label: "Super Admin" },
  { value: "ADMIN", label: "Admin" },
  { value: "SENIOR_SUPPORT", label: "Senior Support" },
  { value: "SERVICE_DESK", label: "Service Desk" },
  { value: "AGENT", label: "Agent" },
];

function normalizeRole(role) {
  return String(role || "").toLowerCase();
}

// What a role would grant — always an array, never the PERMISSIONS object
function permissionsForRole(role) {
  return ROLE_DEFAULT_PERMISSIONS[normalizeRole(role)] || [];
}

// Only show roles the current user is allowed to assign
function assignableRolesFor(currentRole) {
  const role = normalizeRole(currentRole);
  if (role === "super_admin") return ASSIGNABLE_ROLES;
  if (role === "admin") {
    // Admins can assign downward roles only
    return ASSIGNABLE_ROLES.filter((r) =>
      ["SENIOR_SUPPORT", "SERVICE_DESK", "AGENT"].includes(r.value)
    );
  }
  return [];
}

export default function AccessManagement() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const canViewUsers = hasPermission(currentUser, PERMISSIONS.MANAGE_USERS);

  const { data: users, isLoading } = useQuery({
    queryKey: ["users"],
    queryFn: async () => {
      const res = await apiRequest("/api/users");
      return Array.isArray(res?.data) ? res.data : [];
    },
    refetchOnWindowFocus: false,
    enabled: canViewUsers,
  });

  const canEdit = (u) => {
    if (!currentUser || !u) return false;
    if (u.id === currentUser.id) return false;

    const myRole = normalizeRole(currentUser.role);
    const theirRole = normalizeRole(u.role);

    if (myRole === "super_admin") return true;
    if (myRole === "admin") {
      // Admin can't touch other admins or super admins
      return ["senior_support", "service_desk", "agent"].includes(theirRole);
    }
    return false;
  };

  const filtered = useMemo(() => {
    let list = Array.isArray(users) ? users : [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (u) =>
          (u.email || "").toLowerCase().includes(q) ||
          (userDisplayName(u) || "").toLowerCase().includes(q),
      );
    }
    return list;
  }, [users, search]);

  const startEdit = (u) => {
    setEditing({
      id: u.id,
      email: u.email,
      name: userDisplayName(u) || u.email,
      role: String(u.role || "").toUpperCase(),
    });
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await apiRequest(`/api/users/${editing.id}/role`, {
        method: "PATCH",
        body: JSON.stringify({
          role: editing.role,
          permissions_override: JSON.stringify({}),
        }),
      });
      qc.invalidateQueries({ queryKey: ["users"] });
      setEditing(null);
      toast({
        title: "Role updated",
        description: `Permissions now match the ${getRoleLabel(
          editing.role,
        )} role.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Update failed",
        description:
          err?.data?.error || err?.message || "Could not update role",
      });
    } finally {
      setSaving(false);
    }
  };

  // Permissions the selected role would grant (array, safe for .map/.includes)
  const editingPerms = editing ? permissionsForRole(editing.role) : [];
  const availableRoles = assignableRolesFor(currentUser?.role);

  if (!canViewUsers) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Access Management"
          description="Assign roles to users — permissions are derived from role"
        />
        <EmptyState
          icon={UserCog}
          title="You don't have access to this page"
          description="Ask a super admin to grant you the Manage Users permission."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Access Management"
        description="Assign roles to users — permissions are derived from role"
      />

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search users…"
          className="pl-9"
        />
      </div>

      {isLoading ? (
        <LoadingState />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UserCog}
          title="No users to manage"
          description="Users you can manage will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((u) => {
            // getPermissions handles role defaults + permissions_override,
            // and always returns an array
            const perms = getPermissions(u);
            const editable = canEdit(u);

            return (
              <div
                key={u.id}
                className="rounded-xl border border-border bg-card p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-foreground">
                      {userDisplayName(u) || u.email}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {u.email}
                    </div>
                  </div>
                  <span
                    className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${getRoleBadgeStyle(
                      u.role,
                    )}`}
                  >
                    {getRoleLabel(u.role)}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {perms.length === 0 ? (
                    <span className="text-xs text-muted-foreground">
                      No permissions
                    </span>
                  ) : (
                    perms.map((p) => (
                      <span
                        key={p}
                        className="rounded bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground"
                      >
                        {PERMISSION_LABELS[p] || p}
                      </span>
                    ))
                  )}
                </div>

                {editable && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => startEdit(u)}
                  >
                    <Shield className="mr-1.5 h-3.5 w-3.5" />
                    Change role
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => (saving ? null : setEditing(null))}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-border bg-card p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-foreground">
              Change role — {editing.name}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {editing.email}
            </p>

            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-medium text-foreground">
                Role
              </label>
              <Select
                value={editing.role}
                onValueChange={(value) =>
                  setEditing((e) => (e ? { ...e, role: value } : e))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableRoles.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="mt-5">
              <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Permissions granted by this role
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {ALL_PERMISSIONS.map((p) => {
                  const active = editingPerms.includes(p);
                  return (
                    <div
                      key={p}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                        active
                          ? "border-primary bg-primary/5 text-foreground"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {PERMISSION_LABELS[p] || p}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setEditing(null)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                Save role
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}