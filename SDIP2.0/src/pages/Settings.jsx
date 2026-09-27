const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import React, { useState } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings as SettingsIcon, Shield, Mail, Server, Save, Loader2 } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import { LoadingState } from "@/components/sdip/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";

const CATEGORIES = [
  { key: "general", label: "General", icon: SettingsIcon, desc: "Platform-wide configuration" },
  { key: "security", label: "Security", icon: Shield, desc: "Authentication and access policy" },
  { key: "email", label: "Email", icon: Mail, desc: "SMTP and notification infrastructure" },
  { key: "identity", label: "Identity", icon: Server, desc: "Microsoft Entra / OIDC configuration" }
];

const DEFAULT_SETTINGS = [
  { key: "allowed_domain", value: "secutel.co.za", category: "general", description: "Allowed corporate email domain for user invitations" },
  { key: "invitation_expiry_hours", value: "168", category: "security", description: "Invitation link expiration (hours)" },
  { key: "otp_expiry_minutes", value: "10", category: "security", description: "OTP code expiration (minutes)" },
  { key: "max_otp_attempts", value: "5", category: "security", description: "Maximum OTP retry attempts" },
  { key: "session_idle_timeout", value: "30", category: "security", description: "Idle session timeout (minutes)" },
  { key: "smtp_host", value: "", category: "email", description: "SMTP server host (configured via environment)" },
  { key: "entra_tenant_id", value: "", category: "identity", description: "Microsoft Entra tenant ID (environment-based)" },
  { key: "oidc_redirect_uri", value: "", category: "identity", description: "OAuth/OIDC redirect URI" }
];

export default function Settings() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [active, setActive] = useState("general");
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);

  const { data: existing, isLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: () => db.entities.SystemSetting.list(null, 100)
  });

  const settingsByCategory = (cat) => {
    const stored = (existing || []).filter((s) => s.category === cat);
    const defaults = DEFAULT_SETTINGS.filter((s) => s.category === cat);
    // Merge defaults with stored values.
    return defaults.map((d) => {
      const s = stored.find((x) => x.key === d.key);
      return s ? { ...d, id: s.id, value: drafts[s.id] !== undefined ? drafts[s.id] : s.value } : { ...d, value: drafts[d.key] !== undefined ? drafts[d.key] : d.value };
    });
  };

  const updateDraft = (setting, value) => {
    setDrafts((d) => ({ ...d, [setting.id || setting.key]: value }));
  };

  const handleSave = async (cat) => {
    setSaving(true);
    try {
      const settings = settingsByCategory(cat);
      for (const s of settings) {
        const value = drafts[s.id || s.key] !== undefined ? drafts[s.id || s.key] : s.value;
        if (s.id) {
          await db.entities.SystemSetting.update(s.id, { data: { value } });
        } else {
          await db.entities.SystemSetting.create({ key: s.key, value, category: s.category, description: s.description });
        }
      }
      setDrafts({});
      qc.invalidateQueries(["settings"]);
      toast({ title: "Settings saved", description: `${CATEGORIES.find((c) => c.key === cat)?.label} configuration updated.` });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.message });
    } finally { setSaving(false); }
  };

  if (isLoading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Configure platform security, identity, and integration parameters" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        <div className="lg:col-span-1">
          <div className="space-y-1">
            {CATEGORIES.map((c) => {
              const Icon = c.icon;
              return (
                <button
                  key={c.key}
                  onClick={() => setActive(c.key)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                    active === c.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <div>
                    <div className="font-medium">{c.label}</div>
                    <div className={`text-xs ${active === c.key ? "text-primary-foreground/70" : "text-muted-foreground/70"}`}>{c.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-3">
          <div className="rounded-xl border border-border bg-card p-6">
            <div className="space-y-5">
              {settingsByCategory(active).map((s) => (
                <div key={s.key}>
                  <Label className="text-xs">{s.key}</Label>
                  <Input
                    value={drafts[s.id || s.key] !== undefined ? drafts[s.id || s.key] : s.value}
                    onChange={(e) => updateDraft(s, e.target.value)}
                    placeholder={s.category === "security" || s.category === "identity" ? "Configured via environment" : ""}
                    className="mt-1"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">{s.description}</p>
                </div>
              ))}
            </div>
            <div className="mt-6 flex justify-end">
              <Button onClick={() => handleSave(active)} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save {CATEGORIES.find((c) => c.key === active)?.label} settings
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}