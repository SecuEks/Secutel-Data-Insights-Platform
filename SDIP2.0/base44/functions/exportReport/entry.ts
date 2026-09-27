const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import * as XLSX from 'npm:xlsx@0.18.5';
import { jsPDF } from 'npm:jspdf@4.2.1';
import { requireAuth, hasPermission, logAudit } from '../../shared/sdip.ts';
import { fetchReportRecords, buildDetailRows, buildReportFileName, fmtNum } from '../../shared/sdipReport.ts';

// SDIP report export. Renders a persisted report as a professional PDF,
// structured Excel workbook, or clean CSV — always from the structured
// report model plus freshly fetched filtered records, never a screenshot.
// Authorization and audit are enforced server-side.

const MAX_TABLE_ROWS_PDF = 100;
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 48;
const CONTENT_W = PAGE_W - MARGIN * 2;
const ROSE = [225, 29, 72];
const INK = [17, 17, 17];
const GREY = [95, 95, 95];
const LIGHT = [243, 244, 246];
const LINE = [222, 222, 224];
const LOGO_URL = 'https://media.db.com/images/public/6a9e669afb357399f085c325/edc430d28_SecutelLogo.png';

function toBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function truncate(s, n) {
  const str = String(s);
  return str.length > n ? str.slice(0, n - 1) + '…' : str;
}

async function fetchLogoDataUrl() {
  try {
    const res = await fetch(LOGO_URL);
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return 'data:image/png;base64,' + toBase64(buf);
  } catch (e) {
    return null;
  }
}

function csvEscape(v) {
  const s = (v === null || v === undefined) ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCsv(detail) {
  const lines = [detail.headers.join(',')];
  detail.rows.forEach((r) => {
    lines.push(detail.headers.map((h) => csvEscape(r[h])).join(','));
  });
  return lines.join('\n');
}

function buildWorkbook(model, detail) {
  const wb = XLSX.utils.book_new();
  const genAt = String(model.generated_at).slice(0, 19).replace('T', ' ');

  // --- Report Summary ---
  const summaryAoa = [
    ['Secutel Technologies — Secutel Data Insights Platform'],
    ['SDIP Report'],
    [],
    ['Report title', model.title],
    ['Report ID', model.report_ref || '—'],
    ['Version', `v${model.version || 1}`],
    ['Reporting period', model.period.label],
    ['Dataset', model.dataset_label],
    ['Generated on', genAt],
    ['Prepared by', model.generated_by],
    [],
    ['Total records', model.kpis.total_records],
    ['Total value', model.kpis.total_value],
    ['Total quantity', model.kpis.total_quantity],
    ['Distinct agents', model.kpis.unique_agents],
    ['Teams covered', model.kpis.unique_teams],
    ['Regions covered', model.kpis.unique_regions]
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
  wsSummary['!cols'] = [{ wch: 26 }, { wch: 48 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Report Summary');

  // --- KPI Summary ---
  const kpiAoa = [
    ['Metric', 'Value', 'Period'],
    ['Total records', model.kpis.total_records, model.period.label],
    ['Total value', model.kpis.total_value, model.period.label],
    ['Total quantity', model.kpis.total_quantity, model.period.label],
    ['Distinct agents', model.kpis.unique_agents, model.period.label],
    ['Teams covered', model.kpis.unique_teams, model.period.label],
    ['Regions covered', model.kpis.unique_regions, model.period.label]
  ];
  const wsKpi = XLSX.utils.aoa_to_sheet(kpiAoa);
  wsKpi['!cols'] = [{ wch: 24 }, { wch: 20 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, wsKpi, 'KPI Summary');

  // --- Analysis ---
  const analysisAoa = [];
  const pushSection = (title, headers, rows) => {
    analysisAoa.push([title]);
    analysisAoa.push(headers);
    rows.forEach((r) => analysisAoa.push(r));
    analysisAoa.push([]);
  };
  const charts = model.charts || {};
  if (charts.monthly_trend) {
    pushSection('Monthly trend', ['Month', 'Value', 'Quantity', 'Records'],
      charts.monthly_trend.map((t) => [t.label, t.value, t.quantity, t.count]));
  }
  if (charts.team_comparison) {
    pushSection('Team comparison', ['Team', 'Value', 'Quantity', 'Records'],
      charts.team_comparison.map((t) => [t.label, t.value, t.quantity, t.count]));
  }
  if (charts.region_comparison) {
    pushSection('Region comparison', ['Region', 'Value', 'Quantity', 'Records'],
      charts.region_comparison.map((t) => [t.label, t.value, t.quantity, t.count]));
  }
  if (charts.status_distribution) {
    pushSection('Status distribution', ['Status', 'Records', 'Share', 'Value'],
      charts.status_distribution.map((s) => [s.label, s.count, s.share, s.value]));
  }
  if (charts.category_breakdown) {
    pushSection('Category breakdown', ['Category', 'Quantity', 'Value', 'Records'],
      charts.category_breakdown.map((c) => [c.label, c.quantity, c.value, c.count]));
  }
  if (charts.agent_performance) {
    pushSection('Agent performance', ['Agent', 'Records', 'Value'],
      charts.agent_performance.map((a) => [a.label, a.count, a.value]));
  }
  if (analysisAoa.length > 0) {
    const wsAnalysis = XLSX.utils.aoa_to_sheet(analysisAoa);
    wsAnalysis['!cols'] = [{ wch: 26 }, { wch: 14 }, { wch: 14 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, wsAnalysis, 'Analysis');
  }

  // --- Detailed Data ---
  const dataAoa = [detail.headers].concat(detail.rows.map((r) => detail.headers.map((h) => r[h])));
  const wsData = XLSX.utils.aoa_to_sheet(dataAoa);
  wsData['!cols'] = detail.headers.map((h) => ({ wch: Math.min(Math.max(String(h).length + 3, 10), 22) }));
  if (detail.rows.length > 0) {
    wsData['!autofilter'] = {
      ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: detail.rows.length, c: detail.headers.length - 1 } })
    };
  }
  XLSX.utils.book_append_sheet(wb, wsData, 'Detailed Data');

  // --- Parameters ---
  const meth = model.methodology || {};
  const paramsAoa = [
    ['Parameter', 'Value'],
    ['Report title', model.title],
    ['Report ID', model.report_ref || '—'],
    ['Version', `v${model.version || 1}`],
    ['Dataset', meth.dataset || model.dataset_label],
    ['Dataset type', meth.dataset_type || '—'],
    ['Reporting period', meth.reporting_period],
    ['Filters applied', meth.filters],
    ['Records included', meth.records_included],
    ['Data range', meth.data_range || '—'],
    ['Source files', (meth.source_files || []).join(', ') || '—'],
    ['Generated on', genAt],
    ['Prepared by', model.generated_by],
    ['Methodology', meth.pipeline || '—']
  ];
  const wsParams = XLSX.utils.aoa_to_sheet(paramsAoa);
  wsParams['!cols'] = [{ wch: 24 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, wsParams, 'Parameters');

  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}

async function buildPdf(model, detail) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 62;

  const runningHeader = () => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(GREY[0], GREY[1], GREY[2]);
    doc.text('Secutel Technologies — SDIP', MARGIN, 34);
    doc.text(`${model.report_ref || 'SDIP Report'} · v${model.version || 1}`, PAGE_W - MARGIN, 34, { align: 'right' });
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.line(MARGIN, 40, PAGE_W - MARGIN, 40);
  };

  const ensurePage = (currentY, needed) => {
    if (currentY + needed > PAGE_H - 70) {
      doc.addPage();
      runningHeader();
      return 62;
    }
    return currentY;
  };

  const heading = (currentY, text) => {
    const ny = ensurePage(currentY, 30);
    doc.setFillColor(ROSE[0], ROSE[1], ROSE[2]);
    doc.rect(MARGIN, ny - 8, 3, 11, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(String(text).toUpperCase(), MARGIN + 9, ny);
    return ny + 18;
  };

  const para = (currentY, text, size) => {
    const s = size || 9.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(s);
    doc.setTextColor(GREY[0], GREY[1], GREY[2]);
    const lines = doc.splitTextToSize(text, CONTENT_W);
    let ny = currentY;
    lines.forEach((l) => {
      ny = ensurePage(ny, 14);
      doc.text(l, MARGIN, ny);
      ny += s * 1.45;
    });
    return ny;
  };

  runningHeader();

  // ---- Cover / header ----
  const logo = await fetchLogoDataUrl();
  if (logo) {
    try { doc.addImage(logo, 'PNG', MARGIN, y, 120, 120 * 378 / 2041); } catch (e) { /* wordmark fallback below */ }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text('SECUTEL', MARGIN, y + 12);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(ROSE[0], ROSE[1], ROSE[2]);
  doc.text('SDIP', PAGE_W - MARGIN, y + 8, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(GREY[0], GREY[1], GREY[2]);
  doc.text('Secutel Data Insights Platform', PAGE_W - MARGIN, y + 18, { align: 'right' });
  y += 46;
  doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
  doc.line(MARGIN, y, PAGE_W - MARGIN, y);
  y += 26;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(INK[0], INK[1], INK[2]);
  doc.splitTextToSize(model.title, CONTENT_W).forEach((l) => {
    y = ensurePage(y, 26);
    doc.text(l, MARGIN, y);
    y += 23;
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(GREY[0], GREY[1], GREY[2]);
  doc.text(`${model.dataset_label} · ${model.period.label}`, MARGIN, y);
  y += 26;

  const meta = [
    ['Report ID', model.report_ref || '—'],
    ['Version', `v${model.version || 1}`],
    ['Reporting period', model.period.label],
    ['Dataset', model.dataset_label],
    ['Generated on', String(model.generated_at).slice(0, 10)],
    ['Prepared by', model.generated_by]
  ];
  const col2x = PAGE_W / 2 + 24;
  for (let i = 0; i < meta.length; i += 2) {
    y = ensurePage(y, 34);
    const pairs = [[meta[i], MARGIN]];
    if (meta[i + 1]) pairs.push([meta[i + 1], col2x]);
    pairs.forEach((pair) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(GREY[0], GREY[1], GREY[2]);
      doc.text(String(pair[0][0]).toUpperCase(), pair[1], y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      doc.text(String(pair[0][1]).slice(0, 46), pair[1], y + 11);
    });
    y += 34;
  }

  // ---- Executive summary ----
  y = heading(y + 6, 'Executive summary');
  y = para(y, model.summary, 9.5);
  if (model.is_demo) {
    y = para(y, 'Note: this report includes sample data and does not represent actual Secutel operational performance.', 8.5);
  }

  // ---- Key performance indicators ----
  y = heading(y + 8, 'Key performance indicators');
  const kpiList = [
    ['Total records', fmtNum(model.kpis.total_records)],
    ['Total value', fmtNum(model.kpis.total_value)],
    ['Total quantity', fmtNum(model.kpis.total_quantity)],
    ['Distinct agents', fmtNum(model.kpis.unique_agents)],
    ['Teams covered', fmtNum(model.kpis.unique_teams)],
    ['Regions covered', fmtNum(model.kpis.unique_regions)]
  ];
  const boxW = (CONTENT_W - 24) / 3;
  const boxH = 52;
  for (let i = 0; i < kpiList.length; i += 3) {
    y = ensurePage(y, boxH + 12);
    for (let j = 0; j < 3; j++) {
      const item = kpiList[i + j];
      if (!item) break;
      const x = MARGIN + j * (boxW + 12);
      doc.setFillColor(LIGHT[0], LIGHT[1], LIGHT[2]);
      doc.rect(x, y, boxW, boxH, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(GREY[0], GREY[1], GREY[2]);
      doc.text(item[0].toUpperCase(), x + 10, y + 16);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      doc.text(item[1], x + 10, y + 36);
    }
    y += boxH + 12;
  }

  // ---- Performance analysis (data-driven charts drawn natively) ----
  const charts = model.charts || {};
  if (Object.keys(charts).length > 0) {
    y = heading(y + 8, 'Performance analysis');

    const barChart = (title, items, valueKey) => {
      if (!items || items.length === 0) return;
      y = ensurePage(y, 150);
      const capped = items.slice(0, 14);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      doc.text(title, MARGIN, y);
      y += 8;
      const plotH = 92;
      const baseY = y + plotH;
      const gap = 5;
      const bw = (CONTENT_W - gap * (capped.length - 1)) / capped.length;
      let max = 1;
      capped.forEach((it) => { const v = Number(it[valueKey]) || 0; if (v > max) max = v; });
      capped.forEach((it, i) => {
        const v = Number(it[valueKey]) || 0;
        const h = v > 0 ? Math.max((v / max) * plotH, 2) : 0;
        const x = MARGIN + i * (bw + gap);
        doc.setFillColor(ROSE[0], ROSE[1], ROSE[2]);
        doc.rect(x, baseY - h, bw, h, 'F');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(GREY[0], GREY[1], GREY[2]);
        if (h > 10) doc.text(fmtNum(v), x + bw / 2, baseY - h - 3, { align: 'center' });
        doc.text(truncate(it.label, Math.max(5, Math.floor(bw / 3.4))), x + bw / 2, baseY + 8, { align: 'center' });
      });
      doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
      doc.line(MARGIN, baseY, PAGE_W - MARGIN, baseY);
      y = baseY + 20;
      if (items.length > capped.length) {
        y = para(y, `Top ${capped.length} of ${items.length} categories shown.`, 7.5);
      }
    };

    if (charts.monthly_trend) barChart('Monthly trend — total value', charts.monthly_trend, 'value');
    if (charts.team_comparison) barChart('Team comparison — total value', charts.team_comparison, 'value');
    if (charts.region_comparison) barChart('Region comparison — total value', charts.region_comparison, 'value');
    if (charts.category_breakdown) barChart('Category breakdown — total quantity', charts.category_breakdown, 'quantity');
    if (charts.agent_performance) barChart('Agent performance — records', charts.agent_performance, 'count');

    if (charts.status_distribution && charts.status_distribution.length) {
      y = ensurePage(y, 24 + charts.status_distribution.length * 14);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      doc.text('Status distribution', MARGIN, y);
      y += 12;
      charts.status_distribution.forEach((s) => {
        y = ensurePage(y, 14);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(INK[0], INK[1], INK[2]);
        doc.text(truncate(s.label, 44), MARGIN, y);
        doc.text(`${fmtNum(s.count)} records`, PAGE_W - MARGIN - 96, y);
        doc.setTextColor(GREY[0], GREY[1], GREY[2]);
        doc.text(String(s.share), PAGE_W - MARGIN, y, { align: 'right' });
        y += 13;
      });
      y += 6;
    }
  }

  // ---- Detailed results (paginated table, repeated headers, capped at 100 rows) ----
  const tableRows = (detail.rows || []).slice(0, MAX_TABLE_ROWS_PDF);
  y = heading(y + 8, 'Detailed results');
  const colDefs = [
    { key: 'date', w: 0.11, label: 'Date' },
    { key: 'agent', w: 0.13, label: 'Agent' },
    { key: 'team', w: 0.14, label: 'Team' },
    { key: 'region', w: 0.15, label: 'Region' },
    { key: 'status', w: 0.12, label: 'Status' },
    { key: 'category', w: 0.13, label: 'Category' },
    { key: 'quantity', w: 0.11, label: 'Quantity' },
    { key: 'value', w: 0.11, label: 'Value' }
  ].filter((c) => detail.headers.includes(c.key));

  if (colDefs.length === 0 || tableRows.length === 0) {
    y = para(y, 'No detailed records are available for this selection.');
  } else {
    const wSum = colDefs.reduce((s, c) => s + c.w, 0);
    const colWs = colDefs.map((c) => (c.w / wSum) * CONTENT_W);
    const drawHeader = () => {
      doc.setFillColor(LIGHT[0], LIGHT[1], LIGHT[2]);
      doc.rect(MARGIN, y, CONTENT_W, 15, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      let x = MARGIN + 4;
      colDefs.forEach((c, i) => {
        doc.text(c.label.toUpperCase(), x, y + 10);
        x += colWs[i];
      });
      y += 21;
    };
    drawHeader();
    tableRows.forEach((row, idx) => {
      if (y > PAGE_H - 80) {
        doc.addPage();
        runningHeader();
        y = 62;
        drawHeader();
      }
      if (idx % 2 === 1) {
        doc.setFillColor(250, 250, 251);
        doc.rect(MARGIN, y - 8, CONTENT_W, 13, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      let x = MARGIN + 4;
      colDefs.forEach((c, i) => {
        let v = row[c.key];
        if ((c.key === 'quantity' || c.key === 'value') && v !== null && v !== undefined && v !== '') v = fmtNum(v);
        doc.text(truncate(v === null || v === undefined ? '' : String(v), Math.max(4, Math.floor(colWs[i] / 3.6))), x, y);
        x += colWs[i];
      });
      y += 13;
    });
    if ((detail.rows || []).length > MAX_TABLE_ROWS_PDF) {
      y = para(y, `Showing the first ${MAX_TABLE_ROWS_PDF} of ${fmtNum(detail.rows.length)} records. Export the report as Excel or CSV for the full dataset.`, 8);
    }
  }

  // ---- Data sources and methodology ----
  const meth = model.methodology || {};
  y = heading(y + 10, 'Data sources and methodology');
  const methRows = [
    ['Source dataset', meth.dataset],
    ['Reporting period', meth.reporting_period],
    ['Filters applied', meth.filters],
    ['Records included', meth.records_included != null ? fmtNum(meth.records_included) : null],
    ['Data range', meth.data_range],
    ['Source files', (meth.source_files || []).join(', ') || null]
  ];
  methRows.forEach((pair) => {
    const [k, v] = pair;
    if (!v) return;
    y = ensurePage(y, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(GREY[0], GREY[1], GREY[2]);
    doc.text(String(k).toUpperCase(), MARGIN, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    const lines = doc.splitTextToSize(String(v), CONTENT_W - 130);
    doc.text(lines[0], MARGIN + 130, y);
    for (let i = 1; i < lines.length; i++) {
      y = ensurePage(y, 13);
      doc.text(lines[i], MARGIN + 130, y);
    }
    y += 16;
  });
  if (meth.pipeline) y = para(y, meth.pipeline, 8);

  // ---- Footers with page numbers ----
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.line(MARGIN, PAGE_H - 46, PAGE_W - MARGIN, PAGE_H - 46);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(GREY[0], GREY[1], GREY[2]);
    doc.text('Secutel Technologies — Confidential', MARGIN, PAGE_H - 32);
    doc.text(`Page ${i} of ${pages}`, PAGE_W - MARGIN, PAGE_H - 32, { align: 'right' });
    doc.text(`Generated ${String(model.generated_at).slice(0, 10)}`, PAGE_W - MARGIN, PAGE_H - 22, { align: 'right' });
  }

  return doc.output('arraybuffer');
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await db.auth.me();
    const authErr = requireAuth(user);
    if (authErr) return authErr;
    if (!hasPermission(user, 'export_reports')) {
      return Response.json(
        { error: 'Forbidden — you do not have permission to export reports.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { report_id, format } = body;
    if (!report_id || !['pdf', 'xlsx', 'csv'].includes(format)) {
      return Response.json(
        { error: 'A report and a valid export format (PDF, Excel or CSV) are required.', code: 'VALIDATION' },
        { status: 400 }
      );
    }

    const found = await db.asServiceRole.entities.Report.filter({ id: report_id }, null, 1);
    const report = found && found[0];
    if (!report) {
      return Response.json(
        { error: 'The selected report could not be found. It may have been deleted.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }
    const model = report.report_model;
    if (!model || !model.kpis) {
      return Response.json(
        { error: 'This report was generated by an earlier version of the reporting system. Please regenerate it before exporting.', code: 'LEGACY_REPORT' },
        { status: 422 }
      );
    }

    const config = report.filters && report.filters.title
      ? report.filters
      : {
          title: report.title,
          dataset_id: report.dataset_id,
          period_from: report.period_from,
          period_to: report.period_to,
          filters: {}
        };
    const { records } = await fetchReportRecords(base44, config);
    if (records.length === 0) {
      await logAudit(base44, user, 'report.export_failed', {
        result: 'failure',
        target_type: 'report',
        target_id: report.id,
        target_label: report.title,
        description: 'No processed records matched the report configuration.',
        metadata: { format }
      });
      return Response.json(
        { error: 'Export could not be completed because the report no longer has processed records matching its configuration. Regenerate the report and try again.', code: 'EMPTY_DATASET' },
        { status: 422 }
      );
    }

    const detail = buildDetailRows(records);
    const filename = buildReportFileName(model.title, model.period.label, model.version, format);

    let bytes;
    let contentType;
    if (format === 'csv') {
      bytes = new TextEncoder().encode(buildCsv(detail));
      contentType = 'text/csv';
    } else if (format === 'xlsx') {
      bytes = new Uint8Array(buildWorkbook(model, detail));
      contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    } else {
      const pdfBytes = await buildPdf(model, detail);
      bytes = new Uint8Array(pdfBytes);
      contentType = 'application/pdf';
    }

    const formats = Array.from(new Set([...(report.export_formats || []), format]));
    await db.asServiceRole.entities.Report.update(report.id, { export_formats: formats });

    await logAudit(base44, user, 'report.exported', {
      target_type: 'report',
      target_id: report.id,
      target_label: `${model.title} (v${model.version || 1})`,
      description: `Exported report as ${format.toUpperCase()}`,
      metadata: { format, records: records.length, filename }
    });

    return Response.json({
      file_base64: toBase64(bytes),
      filename,
      content_type: contentType
    });
  } catch (error) {
    console.error('exportReport failed:', error.message);
    return Response.json(
      { error: 'The export could not be completed due to an internal error. Please try again.', code: 'INTERNAL' },
      { status: 500 }
    );
  }
}