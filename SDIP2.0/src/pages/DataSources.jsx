import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plug, Plus, Trash2, RefreshCw, Server, Cloud, Webhook, KeyRound, ShieldCheck
} from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import StatusBadge from "@/components/sdip/StatusBadge";
import { LoadingState, EmptyState, ErrorState } from "@/components/sdip/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger
} from "@/components/ui/dialog";
import { apiRequest } from "@/api/apiClient";

const TYPE_ICONS = {
  rest_api: Server, database: Server, oauth: KeyRound, file_share: Cloud, webhook: Webhook
};

export default function DataSources() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checkingId, setCheckingId] = useState(null);
  const [form, setForm] = useState({ name: "", type: "rest_api", auth_type: "api_key", endpoint: "", description: "" });

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["data-sources"],
    queryFn: async () => {
      const response = await apiRequest("/api/integrations");
      return Array.isArray(response?.data) ? response.data : [];
    },
    refetchOnWindowFocus: false,
  });

  const handleCreate = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await apiRequest("/api/integrations", {
        method: "POST",
        body: JSON.stringify(form),
      });
      await qc.invalidateQueries({ queryKey: ["data-sources"] });
      setOpen(false);
      setForm({ name: "", type: "rest_api", auth_type: "api_key", endpoint: "", description: "" });
      toast({ title: "Data source created", description: "Endpoint validation is available from the source card." });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err?.data?.error || err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (source) => {
    setCheckingId(source.id);
    try {
      const response = await apiRequest(`/api/integrations/${source.id}/check`, {
        method: "POST",
      });
      await qc.invalidateQueries({ queryKey: ["data-sources"] });
      toast({
        title: response?.data?.valid ? "Endpoint format is valid" : "Endpoint is invalid",
        description: response?.data?.message || source.name,
      });
    } catch (err) {
      toast({ variant: "destructive", title: "Validation failed", description: err?.data?.error || err.message });
    } finally {
      setCheckingId(null);
    }
  };

  const handleDelete = async (source) => {
    if (!confirm(`Remove data source "${source.name}"?`)) return;
    try {
      await apiRequest(`/api/integrations/${source.id}`, { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: ["data-sources"] });
      toast({ title: "Data source removed" });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err?.data?.error || err.message });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Sources"
        description="Manage external source metadata for future automated ingestion"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => refetch()} disabled={isFetching} aria-label="Refresh data sources">
              <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Refresh
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button><Plus className="mr-2 h-4 w-4" /> Add Data Source</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>New Data Source</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  <div>
                    <Label htmlFor="source-name">Name *</Label>
                    <Input id="source-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. CRM API" />
                  </div>
                  <div>
                    <Label htmlFor="source-type">Type</Label>
                    <select id="source-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm">
                      <option value="rest_api">REST API</option>
                      <option value="database">Database</option>
                      <option value="oauth">OAuth Service</option>
                      <option value="file_share">File Share</option>
                      <option value="webhook">Webhook</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="source-auth">Authentication type</Label>
                    <select id="source-auth" value={form.auth_type} onChange={(e) => setForm({ ...form, auth_type: e.target.value })} className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm">
                      <option value="api_key">API Key</option>
                      <option value="oauth2">OAuth 2.0</option>
                      <option value="basic">Basic Auth</option>
                      <option value="bearer">Bearer Token</option>
                      <option value="none">None</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="source-endpoint">Endpoint URL</Label>
                    <Input id="source-endpoint" value={form.endpoint} onChange={(e) => setForm({ ...form, endpoint: e.target.value })} placeholder="https://api.example.com/v1" />
                  </div>
                  <div>
                    <Label htmlFor="source-description">Description</Label>
                    <Input id="source-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                  </div>
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">
                    This stores endpoint metadata only. Network probing and credential storage are not enabled.
                  </p>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                  <Button onClick={handleCreate} disabled={saving || !form.name.trim()}>
                    {saving ? "Creating…" : "Create"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        }
      />

      {isLoading ? <LoadingState /> : isError ? (
        <ErrorState
          description={error?.message || "Could not load data sources"}
          onRetry={() => refetch()}
        />
      ) : (data || []).length === 0 ? (
        <EmptyState icon={Plug} title="No data sources configured" description="Add an endpoint to keep its configuration metadata in the system." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(data || []).map((source) => {
            const Icon = TYPE_ICONS[source.type] || Server;
            const validationLabel =
              source.endpoint_valid === null || source.endpoint_valid === undefined
                ? "Not checked"
                : source.endpoint_valid
                  ? "Endpoint valid"
                  : "Invalid endpoint";
            return (
              <div key={source.id} className="rounded-xl border border-border bg-card p-5 shadow-sm">
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                    <Icon className="h-5 w-5 text-primary" />
                  </div>
                  <StatusBadge
                    status={
                      source.endpoint_valid === null || source.endpoint_valid === undefined
                        ? "pending"
                        : source.endpoint_valid
                          ? "connected"
                          : "error"
                    }
                    label={validationLabel}
                  />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-foreground">{source.name}</h3>
                <p className="text-xs capitalize text-muted-foreground">{source.type.replaceAll("_", " ")} · {source.auth_type}</p>
                {source.endpoint && <p className="mt-2 truncate text-xs text-muted-foreground">{source.endpoint}</p>}
                <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                  <span className="text-xs text-muted-foreground">
                    {source.last_checked_at
                      ? `Checked ${new Date(source.last_checked_at).toLocaleDateString()}`
                      : "Not checked"}
                  </span>
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleTest(source)}
                      disabled={checkingId === source.id}
                      className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
                      title="Validate endpoint format"
                      aria-label={`Validate endpoint for ${source.name}`}
                    >
                      {checkingId === source.id
                        ? <RefreshCw className="h-4 w-4 animate-spin" />
                        : <ShieldCheck className="h-4 w-4" />}
                    </button>
                    <button
                      onClick={() => handleDelete(source)}
                      className="rounded p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                      title="Remove data source"
                      aria-label={`Remove ${source.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}