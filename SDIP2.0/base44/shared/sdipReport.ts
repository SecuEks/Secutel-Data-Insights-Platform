const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

// Shared SDIP report engine: record fetching, aggregation, report-model
// building and professional file naming. Used by generateReport and
// exportReport so both stages always produce identical, data-faithful output.
// Nothing here invents values — every figure is computed from the validated
// ProcessedRecord rows ingested through the SDIP pipeline.

import { userDisplayName } from './sdip.ts';

const MAX_REPORT_ROWS = 10000;
const TABLE_SAMPLE_ROWS = 500;

const DIMENSION_FIELDS = ['agent', 'team', 'department', 'region', 'status', 'category', 'campaign', 'metric_name'];
const FIELD_LABELS = {
  agent: 'Agent', team: 'Team', department: 'Department', region: 'Region',
  status: 'Status', category: 'Category', campaign: 'Campaign', metric_name: 'Metric'
};

export const DETAIL_COLUMNS = [
  'date', 'agent', 'team', 'region', 'department', 'status', 'category',
  'campaign', 'metric_name', 'record_id', 'quantity', 'value', 'source_file_name'
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtNum(v) {
  const n = Number(v) || 0;
  const s = String(Math.round(n * 100) / 100);
  const parts = s.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return parts.join('.');
}

function monthKeyOf(r) {
  if (r.date) return String(r.date).slice(0, 7);
  if (r.year && r.month) return `${r.year}-${r.month}`;
  return r.month || 'unknown';
}

function monthLabelOf(key) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(key));
  if (m) return `${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
  return String(key);
}

// Dimension equality filter pushed to the database; the date range is applied
// afterwards in JS (records without a date cannot belong to a chosen period,
// so they are excluded rather than guessed).
export function buildDimensionFilter(filters = {}) {
  const filter = {};
  Object.keys(filters || {}).forEach((k) => {
    if (DIMENSION_FIELDS.includes(k) && filters[k]) filter[k] = filters[k];
  });
  return filter;
}

export async function fetchReportRecords(base44, config) {
  const filter = buildDimensionFilter(config.filters);
  if (config.dataset_id) filter.dataset_id = config.dataset_id;

  const pageSize = 500;
  let all = [];
  let skip = 0;
  let hasMore = true;
  while (hasMore && all.length < MAX_REPORT_ROWS) {
    const batch = await db.asServiceRole.entities.ProcessedRecord.filter(filter, '-date', pageSize, skip);
    all = all.concat(batch || []);
    hasMore = (batch || []).length === pageSize;
    skip += pageSize;
  }

  const rangeSet = !!(config.period_from || config.period_to);
  const records = all.filter((r) => {
    if (!rangeSet) return true;
    const d = r.date || '';
    if (!d) return false;
    if (config.period_from && d < config.period_from) return false;
    if (config.period_to && d > config.period_to) return false;
    return true;
  });
  return { records, scanned: all.length };
}

export function aggregateRecords(records) {
  const agents = new Set();
  const teams = new Set();
  const regions = new Set();
  const files = new Set();
  let totalValue = 0;
  let totalQuantity = 0;
  let dateMin = null;
  let dateMax = null;
  const byMonth = {};
  const byTeam = {};
  const byRegion = {};
  const byStatus = {};
  const byCategory = {};
  const byAgent = {};

  records.forEach((r) => {
    totalValue += Number(r.value) || 0;
    totalQuantity += Number(r.quantity) || 0;
    if (r.agent) agents.add(r.agent);
    if (r.team) teams.add(r.team);
    if (r.region) regions.add(r.region);
    if (r.source_file_name) files.add(r.source_file_name);
    const d = r.date || null;
    if (d) {
      if (!dateMin || d < dateMin) dateMin = d;
      if (!dateMax || d > dateMax) dateMax = d;
    }

    const mk = monthKeyOf(r);
    if (!byMonth[mk]) byMonth[mk] = { key: mk, label: monthLabelOf(mk), value: 0, quantity: 0, count: 0 };
    byMonth[mk].value += Number(r.value) || 0;
    byMonth[mk].quantity += Number(r.quantity) || 0;
    byMonth[mk].count += 1;

    if (r.team) {
      if (!byTeam[r.team]) byTeam[r.team] = { label: r.team, value: 0, quantity: 0, count: 0 };
      byTeam[r.team].value += Number(r.value) || 0;
      byTeam[r.team].quantity += Number(r.quantity) || 0;
      byTeam[r.team].count += 1;
    }
    if (r.region) {
      if (!byRegion[r.region]) byRegion[r.region] = { label: r.region, value: 0, quantity: 0, count: 0 };
      byRegion[r.region].value += Number(r.value) || 0;
      byRegion[r.region].quantity += Number(r.quantity) || 0;
      byRegion[r.region].count += 1;
    }
    if (r.status) {
      if (!byStatus[r.status]) byStatus[r.status] = { label: r.status, count: 0, value: 0 };
      byStatus[r.status].count += 1;
      byStatus[r.status].value += Number(r.value) || 0;
    }
    if (r.category) {
      if (!byCategory[r.category]) byCategory[r.category] = { label: r.category, value: 0, quantity: 0, count: 0 };
      byCategory[r.category].value += Number(r.value) || 0;
      byCategory[r.category].quantity += Number(r.quantity) || 0;
      byCategory[r.category].count += 1;
    }
    if (r.agent) {
      if (!byAgent[r.agent]) byAgent[r.agent] = { label: r.agent, count: 0, value: 0 };
      byAgent[r.agent].count += 1;
      byAgent[r.agent].value += Number(r.value) || 0;
    }
  });

  const total = records.length;
  return {
    kpis: {
      total_records: total,
      total_value: Math.round(totalValue * 100) / 100,
      total_quantity: totalQuantity,
      unique_agents: agents.size,
      unique_teams: teams.size,
      unique_regions: regions.size
    },
    date_min: dateMin,
    date_max: dateMax,
    trend: Object.values(byMonth).sort((a, b) => a.key.localeCompare(b.key)),
    team_breakdown: Object.values(byTeam).sort((a, b) => b.value - a.value),
    region_breakdown: Object.values(byRegion).sort((a, b) => b.value - a.value),
    status_breakdown: Object.values(byStatus)
      .sort((a, b) => b.count - a.count)
      .map((s) => ({ ...s, share: `${Math.round((s.count / total) * 1000) / 10}%` })),
    category_breakdown: Object.values(byCategory).sort((a, b) => b.quantity - a.quantity),
    agent_breakdown: Object.values(byAgent).sort((a, b) => b.count - a.count).slice(0, 10),
    source_files: [...files].slice(0, 15)
  };
}

export function buildDetailRows(records, limit) {
  const capped = limit ? records.slice(0, limit) : records;
  const headers = DETAIL_COLUMNS.filter((c) => capped.some((r) => r[c] !== null && r[c] !== undefined && r[c] !== ''));
  const rows = capped.map((r) => {
    const o = {};
    headers.forEach((h) => { o[h] = r[h] === undefined ? '' : r[h]; });
    return o;
  });
  return { headers, rows };
}

export function periodLabelFor(config) {
  if (!config.period_from && !config.period_to) return 'All Time';
  if (config.period_from && !config.period_to) return `From ${config.period_from}`;
  if (!config.period_from && config.period_to) return `Up to ${config.period_to}`;
  return `${config.period_from} to ${config.period_to}`;
}

export function sanitizeFileToken(value) {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export function buildReportFileName(title, periodLabel, version, ext) {
  const name = [
    'SDIP',
    sanitizeFileToken(title),
    sanitizeFileToken(periodLabel),
    `v${version || 1}`
  ].filter(Boolean).join('_');
  return `${name}.${ext}`;
}

// Builds the structured report model rendered by the preview and used by all
// export formats. Only factual, data-derived content — no invented insights.
export function buildReportModel({ user, dataset, config, records, aggregation, is_demo, report_ref, version }) {
  const k = aggregation.kpis;
  const periodLabel = periodLabelFor(config);
  const datasetLabel = dataset ? dataset.name : 'All consolidated datasets';

  const filterBits = Object.entries(config.filters || {})
    .filter(([, v]) => v)
    .map(([key, v]) => `${FIELD_LABELS[key] || key}: ${v}`)
    .join('; ');

  const wanted = Array.isArray(config.charts) ? config.charts : [];
  const charts = {};
  if (wanted.includes('monthly_trend') && aggregation.trend.length >= 2) charts.monthly_trend = aggregation.trend;
  if (wanted.includes('team_comparison') && aggregation.team_breakdown.length >= 1) charts.team_comparison = aggregation.team_breakdown;
  if (wanted.includes('region_comparison') && aggregation.region_breakdown.length >= 1) charts.region_comparison = aggregation.region_breakdown;
  if (wanted.includes('status_distribution') && aggregation.status_breakdown.length >= 1) charts.status_distribution = aggregation.status_breakdown;
  if (wanted.includes('category_breakdown') && aggregation.category_breakdown.length >= 1) charts.category_breakdown = aggregation.category_breakdown;
  if (wanted.includes('agent_performance') && aggregation.agent_breakdown.length >= 1) charts.agent_performance = aggregation.agent_breakdown;

  let summary = `This report consolidates ${fmtNum(k.total_records)} processed records from ${datasetLabel} for the period ${periodLabel}. `;
  if (k.unique_agents || k.unique_teams || k.unique_regions) {
    const parts = [];
    if (k.unique_agents) parts.push(`${fmtNum(k.unique_agents)} distinct agents`);
    if (k.unique_teams) parts.push(`${fmtNum(k.unique_teams)} teams`);
    if (k.unique_regions) parts.push(`${fmtNum(k.unique_regions)} regions`);
    summary += `The underlying data covers ${parts.join(', ')}, with a total recorded value of ${fmtNum(k.total_value)} and total quantity of ${fmtNum(k.total_quantity)}. `;
  } else {
    summary += `The underlying data records a total value of ${fmtNum(k.total_value)} and total quantity of ${fmtNum(k.total_quantity)}. `;
  }
  if (filterBits) summary += `Filters applied: ${filterBits}. `;
  summary += 'All figures are computed directly from validated source records processed through the SDIP pipeline; no values are estimated or interpolated.';

  return {
    report_ref: report_ref || null,
    version: version || null,
    title: config.title,
    period: { from: config.period_from || null, to: config.period_to || null, label: periodLabel },
    dataset: dataset
      ? { id: dataset.id, name: dataset.name, type: dataset.dataset_type || null }
      : { id: null, name: null, type: null },
    dataset_label: datasetLabel,
    generated_at: new Date().toISOString(),
    generated_by: userDisplayName(user),
    filters_applied: { ...(config.filters || {}) },
    is_demo: !!is_demo,
    kpis: {
      total_records: k.total_records,
      total_value: k.total_value,
      total_quantity: k.total_quantity,
      unique_agents: k.unique_agents,
      unique_teams: k.unique_teams,
      unique_regions: k.unique_regions,
      date_min: aggregation.date_min,
      date_max: aggregation.date_max
    },
    charts,
    table: config.include_table === false ? { headers: [], rows: [] } : buildDetailRows(records, TABLE_SAMPLE_ROWS),
    methodology: {
      dataset: datasetLabel,
      dataset_type: dataset ? dataset.dataset_type || null : null,
      reporting_period: periodLabel,
      filters: filterBits || 'None',
      records_included: k.total_records,
      data_range: aggregation.date_min && aggregation.date_max ? `${aggregation.date_min} to ${aggregation.date_max}` : null,
      source_files: aggregation.source_files,
      pipeline: 'Records were ingested through the SDIP data pipeline: source files are parsed, validated and normalised into the dataset\'s canonical schema, with original values preserved for lineage. Figures in this report are computed directly from those validated records; nothing is estimated or fabricated.'
    },
    summary
  };
}