const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import React from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderLock, RotateCcw, Loader2 } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import StatusBadge from "@/components/sdip/StatusBadge";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { ROLE_LABELS } from "@/lib/permissions";

export default function DeletedUsers() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [restoring, setRestoring] = React.useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ["deleted-users"],
    queryFn: () => db.entities.DeletedUser.list("-deletion_date", 50)
  });

  const handleReinstate = async (du) => {
    if (!confirm(`Reinstate ${du.email}? Their previous role (${ROLE_LABELS[du.previous_role]}) will be restored.`)) return;
    setRestoring(du.id);
    try {
      await db.functions.invoke("reinstateUser", { deleted_user_id: du.id });
      qc.invalidateQueries(["deleted-users"]);
      qc.invalidateQueries(["users"]);
      toast({ title: "User reinstated", description: `${du.email} has been restored to active status.` });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.response?.data?.error || err.message });
    } finally { setRestoring(null); }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deleted Users"
        description="Historical record of removed users — preserved for audit, never permanently destroyed"
      />

      {isLoading ? <LoadingState /> : (data || []).length === 0 ? (
        <EmptyState icon={FolderLock} title="No deleted users" description="Removed user records will appear here, preserving their history for reinstatement and audit." />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Previous role</th>
                <th className="px-4 py-3 font-medium">Removed by</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(data || []).map((du) => (
                <tr key={du.id} className="hover:bg-accent/30">
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground">{[du.first_name, du.last_name].filter(Boolean).join(" ") || "—"}</div>
                    <div className="text-xs text-muted-foreground">{du.email}</div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{ROLE_LABELS[du.previous_role] || du.previous_role}</td>
                  <td className="px-4 py-3 text-muted-foreground">{du.deleted_by_name || "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{du.deletion_date ? new Date(du.deletion_date).toLocaleDateString() : "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{du.deletion_reason || "—"}</td>
                  <td className="px-4 py-3">
                    {du.reinstated
                      ? <StatusBadge status="active" label="Reinstated" />
                      : <StatusBadge status="removed" />}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {!du.reinstated && (
                      <Button variant="outline" size="sm" onClick={() => handleReinstate(du)} disabled={restoring === du.id}>
                        {restoring === du.id ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="mr-1.5 h-3.5 w-3.5" />}
                        Reinstate
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}