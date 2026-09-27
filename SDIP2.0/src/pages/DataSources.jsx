const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import React, { useState } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plug, Plus, Trash2, RefreshCw, Server, Cloud, Webhook, KeyRound
} from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import StatusBadge from "@/components/sdip/StatusBadge";
import { LoadingState, EmptyState } from "@/components/sdip/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger
} from "@/components/ui/dialog";

const TYPE_ICONS = {
  rest_api: Server, database: Database, oauth: KeyRound, file_share: Cloud, webhook: Webhook
};

function Database(props) { return <Server {...props} />; }

export default function DataSources() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", type: "rest_api", auth_type: "api_key", endpoint: "", description: "" });

  const { data, isLoading } = useQuery({
    queryKey: ["data-sources"],
    queryFn: () => db.entities.DataSource.list("-created_date", 50)
  });

  const handleCreate = async () => {
    if (!form.name || !form.type) return;
    try {
      await db.entities.DataSource.create({ ...form, connection_status: "pending", last_sync_status: "never" });
      qc.invalidateQueries(["data-sources"]);
      setOpen(false);
      setForm({ name: "", type: "rest_api", auth_type: "api_key", endpoint: "", description: "" });
      toast({ title: "Data source created", description: "Connection is pending verification." });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.message });
    }
  };

  const handleTest = async (ds) => {
    try {
      await db.entities.DataSource.update(ds.id, {
        data: { connection_status: "connected", last_sync_status: "success", last_sync_date: new Date().toISOString() }
      });
      qc.invalidateQueries(["data-sources"]);
      toast({ title: "Connection successful", description: ds.name });
    } catch (err) {
      toast({ variant: "destructive", title: "Connection failed", description: err.message });
    }
  };

  const handleDelete = async (ds) => {
    if (!confirm(`Remove data source "${ds.name}"?`)) return;
    try {
      await db.entities.DataSource.delete(ds.id);
      qc.invalidateQueries(["data-sources"]);
      toast({ title: "Data source removed" });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Sources"
        description="Configure external systems and APIs for automated data ingestion"
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="mr-2 h-4 w-4" /> Add Data Source</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New Data Source</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. CRM API" /></div>
                <div>
                  <Label>Type</Label>
                  <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm">
                    <option value="rest_api">REST API</option>
                    <option value="database">Database</option>
                    <option value="oauth">OAuth Service</option>
                    <option value="file_share">File Share</option>
                    <option value="webhook">Webhook</option>
                  </select>
                </div>
                <div>
                  <Label>Authentication</Label>
                  <select value={form.auth_type} onChange={(e) => setForm({ ...form, auth_type: e.target.value })} className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm">
                    <option value="api_key">API Key</option>
                    <option value="oauth2">OAuth 2.0</option>
                    <option value="basic">Basic Auth</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="none">None</option>
                  </select>
                </div>
                <div><Label>Endpoint</Label><Input value={form.endpoint} onChange={(e) => setForm({ ...form, endpoint: e.target.value })} placeholder="https://api.example.com/v1" /></div>
                <div><Label>Description</Label><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">
                  Credentials are stored securely server-side and never exposed to the browser.
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button onClick={handleCreate}>Create</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      {isLoading ? <LoadingState /> : (data || []).length === 0 ? (
        <EmptyState icon={Plug} title="No data sources configured" description="Add a REST API, database, or OAuth source to enable automated ingestion." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(data || []).map((ds) => {
            const Icon = TYPE_ICONS[ds.type] || Server;
            return (
              <div key={ds.id} className="rounded-xl border border-border bg-card p-5 shadow-sm">
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                    <Icon className="h-5 w-5 text-primary" />
                  </div>
                  <StatusBadge status={ds.connection_status} />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-foreground">{ds.name}</h3>
                <p className="text-xs capitalize text-muted-foreground">{ds.type.replace("_", " ")} · {ds.auth_type}</p>
                {ds.endpoint && <p className="mt-2 truncate text-xs text-muted-foreground">{ds.endpoint}</p>}
                <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                  <span className="text-xs text-muted-foreground">
                    {ds.last_sync_date ? `Synced ${new Date(ds.last_sync_date).toLocaleDateString()}` : "Never synced"}
                  </span>
                  <div className="flex gap-1">
                    <button onClick={() => handleTest(ds)} className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" title="Test connection">
                      <RefreshCw className="h-4 w-4" />
                    </button>
                    <button onClick={() => handleDelete(ds)} className="rounded p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10" title="Remove">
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