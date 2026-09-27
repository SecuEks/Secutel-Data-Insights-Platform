const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import React, { useState, useEffect, useMemo } from "react";

import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend
} from "recharts";
import { BarChart3, Filter, Database } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import KpiCard from "@/components/sdip/KpiCard";
import FilterBar from "@/components/sdip/FilterBar";
import { LoadingState, EmptyState, ErrorState } from "@/components/sdip/States";

export default function Analytics() {
  const [filters, setFilters] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const { data: datasets } = useQuery({
    queryKey: ["datasets"],
    queryFn: () => db.entities.Dataset.list("-created_date", 50)
  });

  const load = async () => {
    setLoading(true); setError(null);
    try {
      const res = await db.functions.invoke("getDashboardData", filters);
      setData(res.data);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const filterDefs = useMemo(() => {
    const defs = [];
    if (datasets?.length) defs.push({ key: "dataset_id", label: "Dataset", options: datasets.map((d) => d.id) });
    // Note: dataset_id options show ids; we map labels below via a lookup.
    return defs;
  }, [datasets]);

  const dsLabel = (id) => datasets?.find((d) => d.id === id)?.name || id;

  if (loading && !data) return <LoadingState label="Loading analytics…" />;
  if (error && !data) return <ErrorState description={error} onRetry={load} />;

  const k = data?.kpis || {};
  const isEmpty = (data?.trend || []).length === 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description="Explore consolidated datasets with interactive filters and comparative views" />

      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><Filter className="h-4 w-4" /> Filters</div>
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Dataset</label>
            <select value={filters.dataset_id || ""} onChange={(e) => setFilters((f) => ({ ...f, dataset_id: e.target.value || undefined }))} className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm">
              <option value="">All datasets</option>
              {(datasets || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          {data?.filters?.years?.length > 0 && (
            <div className="min-w-[140px]">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Year</label>
              <select value={filters.year || ""} onChange={(e) => setFilters((f) => ({ ...f, year: e.target.value || undefined }))} className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm">
                <option value="">All years</option>
                {data.filters.years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          )}
          {data?.filters?.teams?.length > 0 && (
            <div className="min-w-[140px]">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Team</label>
              <select value={filters.team || ""} onChange={(e) => setFilters((f) => ({ ...f, team: e.target.value || undefined }))} className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm">
                <option value="">All teams</option>
                {data.filters.teams.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          )}
          <button onClick={load} className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Apply</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Records" value={(k.total_records || 0).toLocaleString()} icon={Database} accent="blue" />
        <KpiCard label="Value" value={`R ${(k.total_value || 0).toLocaleString()}`} accent="emerald" />
        <KpiCard label="Quantity" value={(k.total_quantity || 0).toLocaleString()} accent="violet" />
        <KpiCard label="Agents" value={k.unique_agents || 0} accent="amber" />
      </div>

      {isEmpty ? (
        <EmptyState icon={BarChart3} title="No data to analyze" description="Apply different filters or upload data to this dataset." />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-card p-5">
            <h3 className="mb-4 text-sm font-semibold text-foreground">Monthly Trend</h3>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={data.trend}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="value" stroke="#6366f1" strokeWidth={2} name="Value" />
                <Line type="monotone" dataKey="quantity" stroke="#10b981" strokeWidth={2} name="Quantity" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="rounded-xl border border-border bg-card p-5">
            <h3 className="mb-4 text-sm font-semibold text-foreground">Team Comparison</h3>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={data.teamBreakdown}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="team" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} fill="#6366f1" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}