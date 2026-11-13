// @ts-nocheck
import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Settings, Shield, Save, Sliders, Activity, CheckCircle2,
  MapPin, Search, RefreshCw, Plus, Database, FileWarning, LockKeyhole
} from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { apiRequest } from "@/api/apiClient";
import useTablePagination from "@/hooks/useTablePagination";
import TablePagination from "@/components/ui/table-pagination";

const TABS = [
  { id: "general", label: "General", icon: Settings, desc: "Platform configuration" },
  { id: "rules", label: "Business Rules", icon: Sliders, desc: "Report thresholds & exclusions" },
  { id: "sites", label: "Site Regions", icon: MapPin, desc: "Upload site mappings" },
  { id: "system", label: "System & Errors", icon: Activity, desc: "Health and failure logs" },
  { id: "security", label: "Security", icon: Shield, desc: "Authentication policy" },
];

export default function SettingsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("general");
  const [saving, setSaving] = useState(false);
  const [savingSite, setSavingSite] = useState("");
  const [siteSearch, setSiteSearch] = useState("");
  const [mappingEdits, setMappingEdits] = useState({});
  const [regionOwners, setRegionOwners] = useState({});
  const [newSite, setNewSite] = useState({ siteName: "", region: "", ownerName: "" });
  const [rulesForm, setRulesForm] = useState({
    vv_threshold: 5,
    inactive_top_n: 15,
    inactive_exclude_regex: "CCTV",
  });

  const settingsQuery = useQuery({
    queryKey: ["app-settings"],
    queryFn: async () => {
      const response = await apiRequest("/api/settings");
      return { settings: response.data, updatedAt: response.updatedAt };
    },
  });
  const sitesQuery = useQuery({
    queryKey: ["settings-site-mappings"],
    queryFn: () => apiRequest("/api/settings/site-mappings"),
    enabled: activeTab === "sites",
  });
  const systemQuery = useQuery({
    queryKey: ["settings-system"],
    queryFn: () => apiRequest("/api/settings/system").then((response) => response.data),
    refetchInterval: activeTab === "system" ? 30000 : false,
  });

  const savedSettings = settingsQuery.data?.settings;
  const sites = sitesQuery.data?.data || [];
  const regions = sitesQuery.data?.regions || [];

  useEffect(() => {
    if (!savedSettings) return;
    setRulesForm({
      vv_threshold: savedSettings.thresholds?.VV_MAINTENANCE ?? 5,
      inactive_top_n: savedSettings.thresholds?.INACTIVE_CAMERAS ?? 15,
      inactive_exclude_regex: savedSettings.excludeRules?.INACTIVE_CAMERAS?.[0]?.match ?? "",
    });
    setRegionOwners(savedSettings.regionSeniorOwners || {});
  }, [savedSettings]);

  const filteredSites = useMemo(() => {
    const query = siteSearch.trim().toLowerCase();
    if (!query) return sites;
    return sites.filter((site) =>
      [site.site_name, site.region, site.owner_name, site.senior]
        .some((value) => String(value || "").toLowerCase().includes(query)),
    );
  }, [sites, siteSearch]);
  const sitePagination = useTablePagination(filteredSites);

  const saveSettings = async (body, successTitle) => {
    setSaving(true);
    try {
      await apiRequest("/api/settings/rules", {
        method: "POST",
        body: JSON.stringify(body),
      });
      await queryClient.invalidateQueries({ queryKey: ["app-settings"] });
      toast({ title: successTitle, description: "Changes apply to new reports and mapping updates." });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to save", description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRules = async () => {
    const vvThreshold = Number(rulesForm.vv_threshold);
    const topN = Number(rulesForm.inactive_top_n);
    if (!Number.isInteger(vvThreshold) || vvThreshold < 0 || !Number.isInteger(topN) || topN < 1) {
      toast({ variant: "destructive", title: "Check the report rules", description: "Thresholds must be whole numbers within the allowed range." });
      return;
    }
    await saveSettings({
      thresholds: { VV_MAINTENANCE: vvThreshold, INACTIVE_CAMERAS: topN },
      excludeRules: {
        INACTIVE_CAMERAS: rulesForm.inactive_exclude_regex.trim()
          ? [{ field: "Device_Name", match: rulesForm.inactive_exclude_regex.trim() }]
          : [],
      },
    }, "Business rules saved");
  };

  const handleSaveRegionOwners = () => saveSettings(
    { regionSeniorOwners: regionOwners },
    "Regional owners saved",
  );

  const saveSiteMapping = async (mapping) => {
    setSavingSite(mapping.siteName);
    try {
      await apiRequest("/api/settings/site-mappings", {
        method: "PUT",
        body: JSON.stringify(mapping),
      });
      setMappingEdits((current) => {
        const next = { ...current };
        delete next[mapping.siteName];
        return next;
      });
      setNewSite({ siteName: "", region: regions[0] || "", ownerName: "" });
      await queryClient.invalidateQueries({ queryKey: ["settings-site-mappings"] });
      toast({ title: "Site mapping saved", description: `${mapping.siteName} is now assigned to ${mapping.region}.` });
    } catch (err) {
      toast({ variant: "destructive", title: "Mapping not saved", description: err.message });
    } finally {
      setSavingSite("");
    }
  };

  const handleAddSite = async (event) => {
    event.preventDefault();
    const region = newSite.region || regions[0];
    if (!newSite.siteName.trim() || !region) return;
    await saveSiteMapping({
      siteName: newSite.siteName.trim(),
      region,
      ownerName: newSite.ownerName.trim() || null,
    });
  };

  const formatBytes = (value) => {
    if (!value) return "—";
    return `${(value / (1024 * 1024)).toFixed(0)} MB`;
  };

  const formatDate = (value) => {
    if (!value) return "Not saved yet";
    return new Date(value).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" });
  };

  const isLoadingSettings = settingsQuery.isLoading;
  const uploadPolicy = systemQuery.data?.uploadPolicy;
  const systemCounts = systemQuery.data?.counts;

  const handleRefreshSystem = async () => {
    setSaving(true);
    try {
      await systemQuery.refetch();
    } catch (err) {
      toast({ variant: "destructive", title: "Refresh failed", description: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Configure platform rules, security, and system health" />

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Sidebar */}
        <div className="flex w-full flex-col gap-1 lg:w-64 shrink-0">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-start gap-3 rounded-xl p-3 text-left transition-colors ${
                  active ? "bg-primary text-primary-foreground" : "hover:bg-accent text-foreground"
                }`}
              >
                <Icon className={`mt-0.5 h-5 w-5 ${active ? "text-primary-foreground" : "text-muted-foreground"}`} />
                <div>
                  <div className="text-sm font-medium">{tab.label}</div>
                  <div className={`text-xs ${active ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                    {tab.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Content Area */}
        <div className="flex-1 rounded-xl border border-border bg-card p-6">
          
          {activeTab === "general" && (
            <div className="max-w-3xl space-y-6">
              <div>
                <h3 className="text-lg font-medium">Current platform configuration</h3>
                <p className="text-sm text-muted-foreground">A live view of persisted business rules and server-enforced upload limits.</p>
              </div>
              {isLoadingSettings ? (
                <p className="text-sm text-muted-foreground">Loading saved settings…</p>
              ) : settingsQuery.isError ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">Unable to load saved settings: {settingsQuery.error.message}</p>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-border p-4">
                      <div className="text-xs font-medium uppercase text-muted-foreground">VV maintenance threshold</div>
                      <div className="mt-1 text-xl font-semibold">{savedSettings?.thresholds?.VV_MAINTENANCE ?? "—"}</div>
                    </div>
                    <div className="rounded-lg border border-border p-4">
                      <div className="text-xs font-medium uppercase text-muted-foreground">Inactive cameras top sites</div>
                      <div className="mt-1 text-xl font-semibold">{savedSettings?.thresholds?.INACTIVE_CAMERAS ?? "—"}</div>
                    </div>
                    <div className="rounded-lg border border-border p-4">
                      <div className="text-xs font-medium uppercase text-muted-foreground">Device exclusion</div>
                      <div className="mt-1 text-sm font-medium">{savedSettings?.excludeRules?.INACTIVE_CAMERAS?.map((rule) => rule.match).join(", ") || "None"}</div>
                    </div>
                    <div className="rounded-lg border border-border p-4">
                      <div className="text-xs font-medium uppercase text-muted-foreground">Settings last updated</div>
                      <div className="mt-1 text-sm font-medium">{formatDate(settingsQuery.data?.updatedAt)}</div>
                    </div>
                  </div>
                  <div className="rounded-lg border border-border p-4">
                    <div className="mb-3 flex items-center gap-2 text-sm font-medium"><Database className="h-4 w-4 text-muted-foreground" /> Server upload policy</div>
                    {uploadPolicy ? (
                      <dl className="grid gap-3 text-sm sm:grid-cols-2">
                        <div><dt className="text-muted-foreground">Maximum file size</dt><dd className="font-medium">{formatBytes(uploadPolicy.maxFileSizeBytes)}</dd></div>
                        <div><dt className="text-muted-foreground">Files per request</dt><dd className="font-medium">{uploadPolicy.maxFilesPerRequest}</dd></div>
                        <div><dt className="text-muted-foreground">Accepted extensions</dt><dd className="font-medium">{uploadPolicy.allowedExtensions.join(", ")}</dd></div>
                        <div><dt className="text-muted-foreground">Team visibility delay</dt><dd className="font-medium">{uploadPolicy.visibilityDelayMinutes} minutes</dd></div>
                      </dl>
                    ) : <p className="text-sm text-muted-foreground">System details are unavailable.</p>}
                  </div>
                </>
              )}
              <p className="text-xs text-muted-foreground">Values shown here are read from the server. Security and deployment settings remain managed in the server environment.</p>
            </div>
          )}

          {activeTab === "rules" && (
            <div className="max-w-xl space-y-6">
              <div>
                <h3 className="text-lg font-medium">Business Rules</h3>
                <p className="text-sm text-muted-foreground">Saved rules are loaded from the server and apply to newly generated reports.</p>
              </div>
              {settingsQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading saved rules…</p> : null}
              {settingsQuery.isError ? <p className="text-sm text-destructive">Could not load rules: {settingsQuery.error.message}</p> : null}
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>VV Maintenance: Minimum Error Threshold</Label>
                  <Input type="number" min="0" max="1000000" step="1" value={rulesForm.vv_threshold} onChange={(e) => setRulesForm({ ...rulesForm, vv_threshold: e.target.value })} />
                  <p className="text-xs text-muted-foreground">Errors with a count at or below this number are excluded from VV reports.</p>
                </div>
                <div className="space-y-2">
                  <Label>Inactive Cameras: Top N Sites</Label>
                  <Input type="number" min="1" max="100000" step="1" value={rulesForm.inactive_top_n} onChange={(e) => setRulesForm({ ...rulesForm, inactive_top_n: e.target.value })} />
                  <p className="text-xs text-muted-foreground">Limit the report to this many highest-count sites.</p>
                </div>
                <div className="space-y-2 border-t border-border pt-4">
                  <Label>Exclude device names matching</Label>
                  <Input value={rulesForm.inactive_exclude_regex} onChange={(e) => setRulesForm({ ...rulesForm, inactive_exclude_regex: e.target.value })} placeholder="e.g. CCTV" />
                  <p className="text-xs text-muted-foreground">This value is treated as a case-insensitive regular expression.</p>
                </div>
              </div>
              <Button onClick={handleSaveRules} disabled={saving || settingsQuery.isLoading}><Save className="mr-2 h-4 w-4" /> Save rules</Button>
            </div>
          )}

          {activeTab === "sites" && (
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-medium">Site and Region Mappings</h3>
                <p className="text-sm text-muted-foreground">Review and override the mappings used by dashboard and report filters.</p>
              </div>
              <form onSubmit={handleAddSite} className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                <div className="space-y-2"><Label htmlFor="new-site-name">Add site</Label><Input id="new-site-name" value={newSite.siteName} onChange={(e) => setNewSite({ ...newSite, siteName: e.target.value })} placeholder="Exact site name" /></div>
                <div className="space-y-2"><Label htmlFor="new-site-region">Region</Label><select id="new-site-region" value={newSite.region || regions[0] || ""} onChange={(e) => setNewSite({ ...newSite, region: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{regions.map((region) => <option key={region} value={region}>{region}</option>)}</select></div>
                <div className="space-y-2"><Label htmlFor="new-site-owner">Owner</Label><Input id="new-site-owner" value={newSite.ownerName} onChange={(e) => setNewSite({ ...newSite, ownerName: e.target.value })} placeholder="Optional owner" /></div>
                <Button type="submit" disabled={!newSite.siteName.trim() || !regions.length || Boolean(savingSite)}><Plus className="mr-2 h-4 w-4" /> Add mapping</Button>
              </form>
              <div className="grid gap-4 rounded-lg border border-border p-4 lg:grid-cols-[1fr_auto] lg:items-end">
                <div>
                  <h4 className="text-sm font-medium">Regional senior owners</h4>
                  <p className="mt-1 text-xs text-muted-foreground">Used when assigning a site to a region. Existing manual site mappings are preserved.</p>
                </div>
                <div className="flex flex-wrap gap-3">
                  {regions.map((region) => <label key={region} className="min-w-40 space-y-1 text-xs text-muted-foreground">{region}<Input value={regionOwners[region] || ""} onChange={(e) => setRegionOwners({ ...regionOwners, [region]: e.target.value })} /></label>)}
                  <Button onClick={handleSaveRegionOwners} disabled={saving || settingsQuery.isLoading}><Save className="mr-2 h-4 w-4" /> Save owners</Button>
                </div>
              </div>
              <div className="relative max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={siteSearch} onChange={(e) => setSiteSearch(e.target.value)} placeholder="Search site, region, owner…" className="pl-9" />
              </div>
              {sitesQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading site mappings…</p> : null}
              {sitesQuery.isError ? <p className="text-sm text-destructive">Could not load site mappings: {sitesQuery.error.message}</p> : null}
              {!sitesQuery.isLoading && !sitesQuery.isError && filteredSites.length === 0 ? <p className="text-sm text-muted-foreground">No site mappings match this search.</p> : null}
              {filteredSites.length > 0 && <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50"><tr className="text-left text-xs uppercase text-muted-foreground"><th className="px-3 py-2">Site</th><th className="px-3 py-2">Region</th><th className="px-3 py-2">Owner</th><th className="px-3 py-2">Source</th><th className="px-3 py-2">Action</th></tr></thead>
                  <tbody className="divide-y divide-border">{sitePagination.visibleItems.map((site) => {
                    const edit = mappingEdits[site.site_name] || { region: site.region, ownerName: site.owner_name || "" };
                    const isDirty = Boolean(mappingEdits[site.site_name]);
                    return <tr key={site.site_name}>
                      <td className="px-3 py-2 font-medium">{site.site_name}</td>
                      <td className="min-w-56 px-3 py-2"><select aria-label={`Region for ${site.site_name}`} value={edit.region} onChange={(e) => setMappingEdits({ ...mappingEdits, [site.site_name]: { ...edit, region: e.target.value } })} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">{regions.map((region) => <option key={region} value={region}>{region}</option>)}</select></td>
                      <td className="min-w-48 px-3 py-2"><Input aria-label={`Owner for ${site.site_name}`} value={edit.ownerName} onChange={(e) => setMappingEdits({ ...mappingEdits, [site.site_name]: { ...edit, ownerName: e.target.value } })} /></td>
                      <td className="px-3 py-2 text-muted-foreground">{site.source}</td>
                      <td className="px-3 py-2"><Button size="sm" variant="outline" disabled={!isDirty || savingSite === site.site_name} onClick={() => saveSiteMapping({ siteName: site.site_name, region: edit.region, ownerName: edit.ownerName.trim() || null })}><Save className="mr-1.5 h-3.5 w-3.5" />Save</Button></td>
                    </tr>;
                  })}</tbody>
                </table>
                <div className="border-t border-border p-3"><TablePagination totalItems={filteredSites.length} currentPage={sitePagination.currentPage} pageCount={sitePagination.pageCount} showAll={sitePagination.showAll} onPageChange={sitePagination.setPage} onShowAllChange={sitePagination.setShowAll} /></div>
              </div>}
            </div>
          )}

          {activeTab === "system" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h3 className="text-lg font-medium">System status</h3><p className="text-sm text-muted-foreground">Live database counts and the latest failed uploads recorded by the server.</p></div>
                <Button variant="outline" size="sm" onClick={handleRefreshSystem} disabled={saving || systemQuery.isFetching}><RefreshCw className={`mr-2 h-4 w-4 ${systemQuery.isFetching ? "animate-spin" : ""}`} />Refresh</Button>
              </div>
              {systemQuery.isError ? <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">System status is unavailable: {systemQuery.error.message}</p> : null}
              {systemQuery.data && <>
                <div className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Database connected</div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Object.entries(systemCounts || {}).map(([label, count]) => <div key={label} className="rounded-lg border border-border p-4"><div className="text-xs font-medium uppercase text-muted-foreground">{label}</div><div className="mt-1 text-2xl font-semibold">{Number(count).toLocaleString("en-ZA")}</div></div>)}</div>
                <div>
                  <h4 className="mb-3 flex items-center gap-2 text-sm font-medium"><FileWarning className="h-4 w-4 text-muted-foreground" /> Recent failed uploads</h4>
                  {systemQuery.data.failedUploads?.length ? <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full text-sm"><thead className="bg-muted/50"><tr className="text-left text-xs uppercase text-muted-foreground"><th className="px-3 py-2">File</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Error</th><th className="px-3 py-2">Uploaded</th></tr></thead><tbody className="divide-y divide-border">{systemQuery.data.failedUploads.map((file) => <tr key={`${file.filename}-${file.uploaded_at}`}><td className="px-3 py-2 font-medium">{file.filename}</td><td className="px-3 py-2">{file.status}</td><td className="max-w-md px-3 py-2 text-muted-foreground">{file.error_message || "No error detail recorded"}</td><td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{formatDate(file.uploaded_at)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-muted-foreground">No failed uploads are currently recorded.</p>}
                </div>
              </>}
            </div>
          )}

          {activeTab === "security" && (
            <div className="max-w-2xl space-y-5">
              <div><h3 className="text-lg font-medium">Deployment-managed security</h3><p className="text-sm text-muted-foreground">Sensitive authentication and network controls are intentionally not editable in this application.</p></div>
              <div className="flex items-start gap-3 rounded-lg border border-border p-4"><LockKeyhole className="mt-0.5 h-5 w-5 text-muted-foreground" /><div className="space-y-2 text-sm"><p className="font-medium">Managed by the server environment</p><p className="text-muted-foreground">JWT signing secrets, CORS origins, identity-provider credentials, and authentication mode must be configured by the deployment owner. They are never exposed or stored as ordinary application settings.</p><p className="text-muted-foreground">Settings writes require an authenticated account with Manage Settings permission and are recorded in the audit log.</p></div></div>
              <div className="text-xs text-muted-foreground">The current access-token and session lifetimes are fixed by the server implementation; changing them requires a reviewed security change.</div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}