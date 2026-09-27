const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { requireAuth, hasPermission, logAudit, userDisplayName } from '../../shared/sdip.ts';
import { fetchReportRecords, aggregateRecords, buildReportModel } from '../../shared/sdipReport.ts';

// SDIP report generation. Builds a structured report model from real
// processed records, versions it, persists it to report history, and audits
// the action. preview_only=true returns the model without persisting, so the
// user can review the layout before saving. All authorization is server-side.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await db.auth.me();
    const authErr = requireAuth(user);
    if (authErr) return authErr;
    if (!hasPermission(user, 'create_reports')) {
      return Response.json(
        { error: 'Forbidden — you do not have permission to generate reports.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    if (!title) {
      return Response.json(
        { error: 'A report title is required.', code: 'VALIDATION' },
        { status: 400 }
      );
    }

    const config = {
      title,
      dataset_id: body.dataset_id || null,
      period_from: body.period_from || null,
      period_to: body.period_to || null,
      filters: body.filters || {},
      charts: Array.isArray(body.charts) && body.charts.length > 0
        ? body.charts
        : ['monthly_trend', 'team_comparison', 'status_distribution'],
      include_table: body.include_table !== false
    };
    if (config.period_from && config.period_to && config.period_from > config.period_to) {
      return Response.json(
        { error: 'The reporting period start date is after the end date. Please review the selected period.', code: 'VALIDATION' },
        { status: 400 }
      );
    }

    let dataset = null;
    if (config.dataset_id) {
      const found = await db.asServiceRole.entities.Dataset.filter({ id: config.dataset_id }, null, 1);
      dataset = found && found[0];
      if (!dataset) {
        return Response.json(
          { error: 'The selected dataset could not be found. It may have been deleted.', code: 'NOT_FOUND' },
          { status: 404 }
        );
      }
    }

    const { records } = await fetchReportRecords(base44, config);
    if (records.length === 0) {
      await logAudit(base44, user, 'report.generation_failed', {
        result: 'failure',
        target_type: 'report',
        target_label: title,
        description: 'No processed records matched the selected dataset, filters and reporting period.',
        metadata: { dataset_id: config.dataset_id }
      });
      const scope = config.dataset_id ? 'the selected dataset contains' : 'there are';
      const period = (config.period_from || config.period_to) ? ' for the selected reporting period' : ' matching the selected filters';
      return Response.json(
        { error: `Report generation could not be completed because ${scope} no processed records${period}.`, code: 'EMPTY_DATASET' },
        { status: 422 }
      );
    }

    const aggregation = aggregateRecords(records);
    const is_demo = records.some((r) => r.is_demo);

    if (body.preview_only) {
      const model = buildReportModel({ user, dataset, config, records, aggregation, is_demo });
      return Response.json({ preview: true, model });
    }

    // Versioning: regenerating the same title creates the next version.
    const priorVersions = await db.asServiceRole.entities.Report.filter({ title }, null, 500);
    const version = (priorVersions || []).length + 1;
    const now = new Date();
    const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const allReports = await db.asServiceRole.entities.Report.filter({}, null, 1000);
    const report_ref = `SDIP-RPT-${ym}-${String((allReports || []).length + 1).padStart(4, '0')}`;

    const model = buildReportModel({ user, dataset, config, records, aggregation, is_demo, report_ref, version });

    const report = await db.asServiceRole.entities.Report.create({
      title,
      dataset_id: config.dataset_id || null,
      dataset_name: dataset ? dataset.name : null,
      period_from: config.period_from || null,
      period_to: config.period_to || null,
      filters: config,
      format: 'pdf',
      status: 'generated',
      summary: `v${version} — ${fmtSummary(model)}`,
      kpi_snapshot: aggregation.kpis,
      version,
      report_ref,
      report_model: model,
      created_by_name: userDisplayName(user),
      export_formats: []
    });

    await logAudit(base44, user, 'report.generated', {
      target_type: 'report',
      target_id: report.id,
      target_label: `${title} (v${version})`,
      description: `Generated report from ${aggregation.kpis.total_records} processed records`,
      metadata: { dataset_id: config.dataset_id, version, report_ref, period: model.period.label }
    });

    return Response.json({ report, model });
  } catch (error) {
    console.error('generateReport failed:', error.message);
    return Response.json(
      { error: 'Report generation could not be completed due to an internal error. Please try again.', code: 'INTERNAL' },
      { status: 500 }
    );
  }
}

function fmtSummary(model) {
  return `${model.kpis.total_records} records · ${model.period.label}`;
}