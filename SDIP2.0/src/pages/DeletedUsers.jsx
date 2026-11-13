import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderLock, RotateCcw, Loader2 } from "lucide-react";

import PageHeader from "@/components/sdip/PageHeader";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import {
  ROLE_LABELS,
  userDisplayName,
  hasPermission,
} from "@/lib/permissions";
import { useAuth } from "@/lib/AuthContext";
import { apiRequest } from "@/api/apiClient";
import useTablePagination from "@/hooks/useTablePagination";
import TablePagination from "@/components/ui/table-pagination";

function formatDate(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleDateString("en-ZA", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

function roleLabel(role) {
  if (!role) return "—";
  const key = String(role).toLowerCase();
  return ROLE_LABELS[key] || role;
}

export default function DeletedUsers() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [restoring, setRestoring] = useState(null);

  const canManageUsers = hasPermission(currentUser, "manage_users");

  const { data, isLoading } = useQuery({
    queryKey: ["deleted-users"],
    queryFn: async () => {
      const res = await apiRequest("/api/users?includeDeleted=true");
      const all = Array.isArray(res?.data) ? res.data : [];
      return all
        .filter((u) => Boolean(u.deletedAt))
        .sort(
          (a, b) =>
            new Date(b.deletedAt).getTime() -
            new Date(a.deletedAt).getTime(),
        );
    },
    refetchOnWindowFocus: false,
    enabled: canManageUsers,
  });

  const deletedUsers = data || [];
  const pagination = useTablePagination(deletedUsers);

  const handleReinstate = async (u) => {
    const roleLabelText = roleLabel(u.role);
    if (
      !confirm(
        `Reinstate ${u.email}?\n\nThey will be restored to active status as ${roleLabelText}.`,
      )
    ) {
      return;
    }

    setRestoring(u.id);
    try {
      await apiRequest(`/api/users/${u.id}/reinstate`, {
        method: "POST",
      });

      qc.invalidateQueries({ queryKey: ["deleted-users"] });
      qc.invalidateQueries({ queryKey: ["users"] });

      toast({
        title: "User reinstated",
        description: `${u.email} has been restored to active status.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed",
        description:
          err?.data?.error ||
          err?.message ||
          "Unable to reinstate the user",
      });
    } finally {
      setRestoring(null);
    }
  };

  // -----------------------------------------------------------------
  // Permission gate
  // -----------------------------------------------------------------
  if (!canManageUsers) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Deleted Users"
          description="Historical record of removed users — preserved for audit, never permanently destroyed"
        />
        <EmptyState
          icon={FolderLock}
          title="You don't have access to this page"
          description="Ask a super admin to grant you the Manage Users permission."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deleted Users"
        description="Historical record of removed users — preserved for audit, never permanently destroyed"
      />

      {isLoading ? (
        <LoadingState />
      ) : deletedUsers.length === 0 ? (
        <EmptyState
          icon={FolderLock}
          title="No deleted users"
          description="Removed user records will appear here, preserving their history for reinstatement and audit."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Removed by</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pagination.visibleItems.map((u) => (
                <tr key={u.id} className="hover:bg-accent/30">
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground">
                      {userDisplayName(u) || "—"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {u.email}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {roleLabel(u.role)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">—</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {formatDate(u.deletedAt)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {u.deletionReason || "—"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleReinstate(u)}
                      disabled={restoring === u.id}
                    >
                      {restoring === u.id ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      Reinstate
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!isLoading && deletedUsers.length > 0 && (
        <TablePagination
          totalItems={deletedUsers.length}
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