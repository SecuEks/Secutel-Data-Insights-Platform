// @ts-nocheck
import React, { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, Search, UserPlus, Eye, Trash2 } from "lucide-react";

import PageHeader from "@/components/sdip/PageHeader";
import StatusBadge from "@/components/sdip/StatusBadge";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/use-toast";
import {
  ROLE_LABELS,
  ROLE_BADGE_STYLES,
  userDisplayName,
  hasPermission,
} from "@/lib/permissions";
import { useAuth } from "@/lib/AuthContext";
import { apiRequest } from "@/api/apiClient";
import useTablePagination from "@/hooks/useTablePagination";
import TablePagination from "@/components/ui/table-pagination";

function normalizeRole(role) {
  if (!role) return "";
  return String(role).toLowerCase();
}

function getUserStatus(user) {
  if (user.deletedAt) return "removed";
  if (user.isActive === false) return "suspended";
  return "active";
}

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [removing, setRemoving] = useState(null);

  const canManageUsers = hasPermission(currentUser, "manage_users");

  const {
    data: usersResponse,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["users"],
    queryFn: () => apiRequest("/api/users"),
    enabled: canManageUsers,
    refetchOnWindowFocus: false,
  });

  const users = usersResponse?.data || [];

  const filtered = useMemo(() => {
    let list = users;

    if (search) {
      const q = search.toLowerCase();
      list = list.filter((u) => {
        const name = userDisplayName(u) || "";
        return (
          (u.email || "").toLowerCase().includes(q) ||
          name.toLowerCase().includes(q)
        );
      });
    }

    if (roleFilter) {
      list = list.filter((u) => normalizeRole(u.role) === roleFilter);
    }

    if (statusFilter) {
      list = list.filter((u) => getUserStatus(u) === statusFilter);
    }

    return list;
  }, [users, search, roleFilter, statusFilter]);
  const pagination = useTablePagination(filtered);

  const handleRemove = async (u) => {
    const reason = window.prompt(
      `Reason for removing ${u.email}?`,
      "No longer with the organization",
    );

    if (reason === null) return;

    if (!reason.trim()) {
      toast({
        variant: "destructive",
        title: "Reason required",
        description: "Please provide a reason before removing the user.",
      });
      return;
    }

    setRemoving(u.id);

    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: "DELETE",
        body: JSON.stringify({ reason: reason.trim() }),
      });

      await qc.invalidateQueries({ queryKey: ["users"] });
      await qc.invalidateQueries({ queryKey: ["deleted-users"] });

      toast({
        title: "User removed",
        description: `${u.email} was soft-deleted and preserved in history.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed",
        description:
          err?.data?.error || err?.message || "Unable to remove user.",
      });
    } finally {
      setRemoving(null);
    }
  };

  // -----------------------------------------------------------------
  // Permission gate
  // -----------------------------------------------------------------
  if (!canManageUsers) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="User Management"
          description="Provision, manage, and audit user access across the platform"
        />
        <EmptyState
          icon={Users}
          title="You don't have access to this page"
          description="Ask a super admin to grant you the Manage Users permission."
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="User Management"
          description="Provision, manage, and audit user access across the platform"
          actions={
            <Link to="/users/add">
              <Button>
                <UserPlus className="mr-2 h-4 w-4" />
                Add User
              </Button>
            </Link>
          }
        />

        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/5 dark:text-rose-400">
          Unable to load users from the SDIP server.
          <div className="mt-1 text-xs opacity-80">{error.message}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="User Management"
        description="Provision, manage, and audit user access across the platform"
        actions={
          <Link to="/users/add">
            <Button>
              <UserPlus className="mr-2 h-4 w-4" />
              Add User
            </Button>
          </Link>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or email…"
            className="pl-9"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="">All roles</option>
          <option value="super_admin">Super Admin</option>
          <option value="admin">Admin</option>
          <option value="agent">Agent</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="removed">Removed</option>
        </select>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No users found"
          description="Try adjusting your filters or add a new user."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Last login</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pagination.visibleItems.map((u) => {
                const status = getUserStatus(u);
                const role = normalizeRole(u.role);

                return (
                  <tr key={u.id} className="hover:bg-accent/30">
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">
                        {userDisplayName(u) || "—"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {u.email}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          ROLE_BADGE_STYLES[role] || ""
                        }`}
                      >
                        {ROLE_LABELS[role] || u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={status} />
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {u.lastLoginAt
                        ? new Date(u.lastLoginAt).toLocaleDateString()
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Link
                          to={`/users/${u.id}`}
                          className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                          title="View details"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>

                        {u.id !== currentUser?.id && status !== "removed" && (
                          <button
                            onClick={() => handleRemove(u)}
                            disabled={removing === u.id}
                            className="rounded p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-rose-500/10"
                            title="Remove user"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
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