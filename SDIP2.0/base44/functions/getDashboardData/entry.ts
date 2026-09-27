const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

// Server-side dashboard aggregation. Reads ProcessedRecord (service role for
// cross-user consolidation), applies filters, and returns KPIs + chart series.
// The browser never loads raw record sets — only aggregated results.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await db.auth.me();
    if (!user) return Response.json({ error: "Unauthorized", code: "AUTH_REQUIRED" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { dataset_id, year, month, team, department, region, status, agent } = body;

    // Build a filter from the provided dashboard filters.
    const filter = {};
    if (dataset_id) filter.dataset_id = dataset_id;
    if (year) filter.year = Number(year);
    if (month) filter.month = month;
    if (team) filter.team = team;
    if (department) filter.department = department;
    if (region) filter.region = region;
    if (status) filter.status = status;
    if (agent) filter.agent = agent;

    // Paginated fetch — aggregate in-memory for the MVP. The architecture allows
    // replacing this with a server-side aggregation query later.
    const pageSize = 500;
    let all = [];
    let skip = 0;
    let hasMore = true;
    while (hasMore && all.length < 5000) {
      const batch = await db.asServiceRole.entities.ProcessedRecord.filter(filter, '-date', pageSize, skip);
      all = all.concat(batch || []);
      hasMore = (batch || []).length === pageSize;
      skip += pageSize;
    }

    const records = all;
    const totalQuantity = records.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
    const totalValue = records.reduce((s, r) => s + (Number(r.value) || 0), 0);
    const uniqueAgents = new Set(records.map((r) => r.agent).filter(Boolean)).size;
    const uniqueTeams = new Set(records.map((r) => r.team).filter(Boolean)).size;

    // Monthly trend (value + quantity by month).
    const byMonth = {};
    records.forEach((r) => {
      const m = r.month || "unknown";
      if (!byMonth[m]) byMonth[m] = { month: m, value: 0, quantity: 0, count: 0 };
      byMonth[m].value += Number(r.value) || 0;
      byMonth[m].quantity += Number(r.quantity) || 0;
      byMonth[m].count += 1;
    });
    const trend = Object.values(byMonth).sort((a, b) => a.month.localeCompare(b.month));

    // By team (comparison).
    const byTeam = {};
    records.forEach((r) => {
      const t = r.team || "Unassigned";
      if (!byTeam[t]) byTeam[t] = { team: t, value: 0, quantity: 0 };
      byTeam[t].value += Number(r.value) || 0;
      byTeam[t].quantity += Number(r.quantity) || 0;
    });
    const teamBreakdown = Object.values(byTeam).sort((a, b) => b.value - a.value).slice(0, 8);

    // By region.
    const byRegion = {};
    records.forEach((r) => {
      const reg = r.region || "Unknown";
      if (!byRegion[reg]) byRegion[reg] = { region: reg, value: 0, quantity: 0 };
      byRegion[reg].value += Number(r.value) || 0;
      byRegion[reg].quantity += Number(r.quantity) || 0;
    });
    const regionBreakdown = Object.values(byRegion).sort((a, b) => b.value - a.value);

    // By status (distribution).
    const byStatus = {};
    records.forEach((r) => {
      const s = r.status || "unknown";
      if (!byStatus[s]) byStatus[s] = { status: s, count: 0, value: 0 };
      byStatus[s].count += 1;
      byStatus[s].value += Number(r.value) || 0;
    });
    const statusBreakdown = Object.values(byStatus);

    // By category.
    const byCategory = {};
    records.forEach((r) => {
      const c = r.category || "Uncategorized";
      if (!byCategory[c]) byCategory[c] = { category: c, value: 0, quantity: 0 };
      byCategory[c].value += Number(r.value) || 0;
      byCategory[c].quantity += Number(r.quantity) || 0;
    });
    const categoryBreakdown = Object.values(byCategory).sort((a, b) => b.value - a.value).slice(0, 6);

    // Filter option lists (for the filter bar).
    const years = [...new Set(records.map((r) => r.year).filter(Boolean))].sort();
    const months = [...new Set(records.map((r) => r.month).filter(Boolean))].sort();
    const teams = [...new Set(records.map((r) => r.team).filter(Boolean))].sort();
    const departments = [...new Set(records.map((r) => r.department).filter(Boolean))].sort();
    const regions = [...new Set(records.map((r) => r.region).filter(Boolean))].sort();
    const statuses = [...new Set(records.map((r) => r.status).filter(Boolean))].sort();
    const agentsList = [...new Set(records.map((r) => r.agent).filter(Boolean))].sort();

    return Response.json({
      kpis: {
        total_records: records.length,
        total_value: totalValue,
        total_quantity: totalQuantity,
        unique_agents: uniqueAgents,
        unique_teams: uniqueTeams
      },
      trend,
      teamBreakdown,
      regionBreakdown,
      statusBreakdown,
      categoryBreakdown,
      filters: { years, months, teams, departments, regions, statuses, agents: agentsList },
      is_demo: records.some((r) => r.is_demo)
    });
  } catch (error) {
    return Response.json({ error: error.message || "Internal error", code: "INTERNAL" }, { status: 500 });
  }
}