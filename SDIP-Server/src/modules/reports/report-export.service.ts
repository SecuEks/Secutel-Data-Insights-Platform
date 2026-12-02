import fs from 'node:fs'
import path from 'node:path'

import ExcelJS from 'exceljs'
import PDFDocument from 'pdfkit'

import { db } from '../../db/client.js'
import type {
  ReportResponse,
  ReportAnalysisRowResponse,
} from './report.types.js'
import {
  renderHorizontalBarPng,
  renderPiePng,
} from './chart-render.service.js'

export type ExportFormat = 'pdf' | 'xlsx' | 'csv' | 'csv-raw'

export type ExportOptions = {
  /**
   * When true (default), the export includes a raw-data section:
   *   - xlsx: a "Raw Data" sheet (unfiltered — every source row)
   *   - pdf:  an "Appendix: Raw Source Data" section (unfiltered)
   * `csv-raw` always returns raw data; `csv` ignores this flag.
   */
  includeRawData?: boolean
  /**
   * When true (default), the export includes a "Key Findings" section
   * generated from the analysis data.
   */
  includeInsights?: boolean
}

export type ExportResult = {
  buffer: Buffer
  filename: string
  contentType: string
}

// ---------------------------------------------------------------------------
// Insights
// ---------------------------------------------------------------------------
export type ReportInsightKind =
  | 'overview'
  | 'finding'
  | 'increase'
  | 'decrease'
  | 'new'
  | 'resolved'
  | 'warning'

export type ReportInsight = {
  kind: ReportInsightKind
  section: string
  text: string
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------
const LOGO_CANDIDATES = [
  path.join(process.cwd(), 'src', 'assets', 'SecutelLogo.png'),
  path.join(process.cwd(), 'dist', 'assets', 'SecutelLogo.png'),
  path.join(process.cwd(), 'data', 'assets', 'SecutelLogo.png'),
]

function findLogoPath(): string | null {
  for (const candidate of LOGO_CANDIDATES) {
    try {
      if (fs.existsSync(candidate)) return candidate
    } catch { /* ignore */ }
  }
  return null
}

function buildFilename(report: ReportResponse, format: ExportFormat) {
  const safeName = report.reportName
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
  const suffix = format === 'csv-raw' ? 'raw.csv' : format
  return `${safeName || 'sdip_report'}.${suffix}`
}

function isComparisonReport(report: ReportResponse): boolean {
  return report.reportType === 'CONFIGURATION_ERRORS'
}

/**
 * Filter rules for the "system report" (Analysis sheet + aggregated CSV):
 *   - Comparison reports: keep a row if either week has a non-zero count.
 *     This means a category that disappeared (current=0, previous>0) still
 *     shows up as a "resolved" signal.
 *   - Non-comparison reports: keep a row if value > 0. Removes only true zeros.
 * Raw Data sheet is NEVER filtered — every source row is present.
 */
function filterVisibleRows(
  rows: ReportAnalysisRowResponse[],
  comparison: boolean,
): ReportAnalysisRowResponse[] {
  return rows.filter((row) => {
    const current = row.value ?? 0
    const previous = row.secondaryValue ?? 0
    if (comparison) {
      return current !== 0 || previous !== 0
    }
    return current !== 0
  })
}

function countFiltered(
  report: ReportResponse,
  comparison: boolean,
): { kept: number; removed: number } {
  let kept = 0
  let removed = 0
  for (const analysis of report.analyses) {
    const visible = filterVisibleRows(analysis.rows, comparison)
    kept += visible.length
    removed += analysis.rows.length - visible.length
  }
  return { kept, removed }
}

// ---------------------------------------------------------------------------
// Insights generation
// ---------------------------------------------------------------------------
function pct(n: number, total: number): string {
  if (total <= 0) return '0.0%'
  return `${((n / total) * 100).toFixed(1)}%`
}

function num(n: number): string {
  return n.toLocaleString('en-ZA')
}

/**
 * Rule-based insights derived from the analysis rows. No external service.
 * Pure function — same report produces the same insights every time.
 */
export function generateInsights(report: ReportResponse): ReportInsight[] {
  const insights: ReportInsight[] = []
  const comparison = isComparisonReport(report)

  // ---- Overview ----
  insights.push({
    kind: 'overview',
    section: 'Overview',
    text: `${report.reportName} was generated from ${num(report.sourceRecords)} source records across ${report.analyses.length} analys${report.analyses.length === 1 ? 'is' : 'es'}.`,
  })

  for (const analysis of report.analyses) {
    const visible = filterVisibleRows(analysis.rows, comparison)
    if (visible.length === 0) continue

    const totalCurrent = visible.reduce((s, r) => s + (r.value ?? 0), 0)
    const totalPrevious = comparison
      ? visible.reduce((s, r) => s + (r.secondaryValue ?? 0), 0)
      : 0

    const sortedByCurrent = [...visible].sort(
      (a, b) => (b.value ?? 0) - (a.value ?? 0),
    )
    const top = sortedByCurrent[0]

    // ---- Top category ----
    if (top) {
      insights.push({
        kind: 'finding',
        section: analysis.analysisName,
        text: `${top.dimension} is the leading category in ${analysis.analysisName}, with ${num(top.value)} record${top.value === 1 ? '' : 's'} (${pct(top.value, totalCurrent)} of the visible total).`,
      })
    }

    // ---- Concentration (top 3) ----
    if (sortedByCurrent.length >= 3) {
      const top3 = sortedByCurrent.slice(0, 3)
      const top3Total = top3.reduce((s, r) => s + (r.value ?? 0), 0)
      insights.push({
        kind: 'finding',
        section: analysis.analysisName,
        text: `The top three categories (${top3.map((r) => r.dimension).join(', ')}) account for ${pct(top3Total, totalCurrent)} of all ${analysis.analysisName} activity.`,
      })
    }

    // ---- Long tail ----
    if (sortedByCurrent.length >= 5) {
      const tail = sortedByCurrent.slice(3)
      const tailTotal = tail.reduce((s, r) => s + (r.value ?? 0), 0)
      if (tailTotal > 0) {
        insights.push({
          kind: 'finding',
          section: analysis.analysisName,
          text: `The remaining ${tail.length} categor${tail.length === 1 ? 'y' : 'ies'} contribute ${pct(tailTotal, totalCurrent)} of ${analysis.analysisName} activity.`,
        })
      }
    }

    // ---- Comparison-specific insights ----
    if (comparison) {
      const netChange = totalCurrent - totalPrevious
      if (netChange !== 0) {
        const verb = netChange > 0 ? 'increased' : 'decreased'
        const direction = netChange > 0 ? 'up' : 'down'
        insights.push({
          kind: netChange > 0 ? 'increase' : 'decrease',
          section: analysis.analysisName,
          text: `Overall ${analysis.analysisName} activity ${verb} by ${num(Math.abs(netChange))} (${direction} from ${num(totalPrevious)} to ${num(totalCurrent)}, ${pct(Math.abs(netChange), totalPrevious || 1)} change).`,
        })
      }

      const withChange = visible
        .filter((r) => r.secondaryValue !== undefined)
        .map((r) => ({
          row: r,
          change: (r.value ?? 0) - (r.secondaryValue ?? 0),
          current: r.value ?? 0,
          previous: r.secondaryValue ?? 0,
        }))

      const increases = withChange
        .filter((c) => c.change > 0)
        .sort((a, b) => b.change - a.change)
      const decreases = withChange
        .filter((c) => c.change < 0)
        .sort((a, b) => a.change - b.change)

      if (increases.length > 0) {
        const topInc = increases[0]
        if (topInc) {
          const pctStr =
            topInc.previous > 0
              ? ` (+${((topInc.change / topInc.previous) * 100).toFixed(1)}%)`
              : ' (new)'
          insights.push({
            kind: 'increase',
            section: analysis.analysisName,
            text: `${topInc.row.dimension} increased the most, up ${num(topInc.change)} from ${num(topInc.previous)} to ${num(topInc.current)}${pctStr}.`,
          })
        }
      }

      if (decreases.length > 0) {
        const topDec = decreases[0]
        if (topDec) {
          const pctStr =
            topDec.previous > 0
              ? ` (${((topDec.change / topDec.previous) * 100).toFixed(1)}%)`
              : ''
          insights.push({
            kind: 'decrease',
            section: analysis.analysisName,
            text: `${topDec.row.dimension} decreased the most, down ${num(Math.abs(topDec.change))} from ${num(topDec.previous)} to ${num(topDec.current)}${pctStr}.`,
          })
        }
      }

      const appeared = visible.filter(
        (r) => (r.value ?? 0) > 0 && (r.secondaryValue ?? 0) === 0,
      )
      if (appeared.length > 0) {
        const sample = appeared.slice(0, 3).map((r) => r.dimension).join(', ')
        insights.push({
          kind: 'new',
          section: analysis.analysisName,
          text: `${appeared.length} new categor${appeared.length === 1 ? 'y' : 'ies'} appeared this period (${sample}${appeared.length > 3 ? ', …' : ''}).`,
        })
      }

      const resolved = visible.filter(
        (r) => (r.value ?? 0) === 0 && (r.secondaryValue ?? 0) > 0,
      )
      if (resolved.length > 0) {
        const sample = resolved.slice(0, 3).map((r) => r.dimension).join(', ')
        insights.push({
          kind: 'resolved',
          section: analysis.analysisName,
          text: `${resolved.length} categor${resolved.length === 1 ? 'y' : 'ies'} had activity last period but none this period (${sample}${resolved.length > 3 ? ', …' : ''}).`,
        })
      }
    }
  }

  return insights
}

// ---------------------------------------------------------------------------
// Raw data loader — matches buildReport's fileId semantics
// ---------------------------------------------------------------------------
type RawRecordSet = {
  headers: string[]
  rows: Array<Record<string, unknown>>
}

type StoredRawRow = {
  source_row_number: number
  raw_data: string
}

async function loadRawRecords(
  datasetId: string,
  fileId: string | undefined | null,
): Promise<RawRecordSet> {
  if (!datasetId) {
    return { headers: [], rows: [] }
  }

  // Mirrors buildReport: when fileId is null/empty, drop the
  // source_file_id filter and pull all records for the dataset.
  const fileClause = fileId ? 'AND source_file_id = ?' : ''
  const params: unknown[] = [datasetId]
  if (fileId) params.push(fileId)

  const stored = await db
    .prepare(
      `SELECT source_row_number, raw_data
       FROM processed_records
       WHERE dataset_id = ? ${fileClause}
       ORDER BY source_row_number`,
    )
    .all<StoredRawRow>(...params)

  if (stored.length === 0) {
    return { headers: [], rows: [] }
  }

  const columnOrder: string[] = []
  const seen = new Set<string>()
  const parsed: Array<{ __row: number; data: Record<string, unknown> }> = []

  for (const rec of stored) {
    let data: Record<string, unknown> = {}
    try {
      data = JSON.parse(rec.raw_data) as Record<string, unknown>
    } catch {
      data = { __unparsed: rec.raw_data }
    }
    for (const key of Object.keys(data)) {
      if (!seen.has(key)) {
        seen.add(key)
        columnOrder.push(key)
      }
    }
    parsed.push({ __row: rec.source_row_number, data })
  }

  const headers = ['source_row_number', ...columnOrder]
  const rows = parsed.map(({ __row, data }) => {
    const out: Record<string, unknown> = { source_row_number: __row }
    for (const key of columnOrder) {
      out[key] = data[key] ?? ''
    }
    return out
  })

  return { headers, rows }
}

// ---------------------------------------------------------------------------
// CSV helpers
// ---------------------------------------------------------------------------
function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return ''
  const s = String(value)
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

// ---------------------------------------------------------------------------
// CSV — aggregated (filtered: zero-value categories removed)
// ---------------------------------------------------------------------------
function generateCsv(report: ReportResponse): Buffer {
  const isComp = isComparisonReport(report)
  const lines: string[] = []

  if (isComp) {
    lines.push('Analysis,Dimension,Current Week,Previous Week')
    for (const analysis of report.analyses) {
      for (const row of filterVisibleRows(analysis.rows, true)) {
        lines.push(
          `"${analysis.analysisName}","${row.dimension}",${row.value},${row.secondaryValue ?? 0}`,
        )
      }
    }
  } else {
    lines.push('Analysis,Dimension,Value')
    for (const analysis of report.analyses) {
      for (const row of filterVisibleRows(analysis.rows, false)) {
        lines.push(`"${analysis.analysisName}","${row.dimension}",${row.value}`)
      }
    }
  }

  return Buffer.from(lines.join('\r\n'), 'utf8')
}

// ---------------------------------------------------------------------------
// CSV — raw only (unfiltered — every source row)
// ---------------------------------------------------------------------------
async function generateRawCsv(report: ReportResponse): Promise<Buffer> {
  const { headers, rows } = await loadRawRecords(report.datasetId, report.fileId)
  if (rows.length === 0) {
    return Buffer.from('No raw records available for this report.\r\n', 'utf8')
  }

  const lines: string[] = []
  lines.push(headers.map(csvEscape).join(','))
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(','))
  }
  return Buffer.from(lines.join('\r\n'), 'utf8')
}

// ---------------------------------------------------------------------------
// XLSX — sheet builders
// ---------------------------------------------------------------------------
function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF333333' },
  }
}

function addInsightsSheet(
  workbook: ExcelJS.Workbook,
  insights: ReportInsight[],
): void {
  const sheet = workbook.addWorksheet('Key Findings', {
    properties: { defaultColWidth: 30 },
    views: [{ state: 'frozen', ySplit: 3 }],
  })

  sheet.columns = [
    { key: 'section', width: 26 },
    { key: 'kind', width: 16 },
    { key: 'text', width: 100 },
  ]

  // Title block
  const titleRow = sheet.addRow(['Key Findings'])
  titleRow.font = { bold: true, size: 14, color: { argb: 'FF111111' } }
  sheet.mergeCells(`A1:C1`)

  const countRow = sheet.addRow([
    `${insights.length} key finding${insights.length === 1 ? '' : 's'} identified`,
  ])
  countRow.font = { italic: true, size: 10, color: { argb: 'FF666666' } }
  sheet.mergeCells(`A2:C2`)

  sheet.addRow([])

  // Header row
  const headerRow = sheet.addRow(['Section', 'Type', 'Finding'])
  styleHeaderRow(headerRow)

  const kindLabel: Record<ReportInsightKind, string> = {
    overview: 'Overview',
    finding: 'Observation',
    increase: 'Increase',
    decrease: 'Decrease',
    new: 'New',
    resolved: 'Resolved',
    warning: 'Warning',
  }

  for (const insight of insights) {
    const row = sheet.addRow([
      insight.section,
      kindLabel[insight.kind],
      insight.text,
    ])
    if (insight.kind === 'increase') {
      row.getCell(2).font = { color: { argb: 'FFB91C1C' }, bold: true }
    } else if (insight.kind === 'decrease' || insight.kind === 'resolved') {
      row.getCell(2).font = { color: { argb: 'FF15803D' }, bold: true }
    } else if (insight.kind === 'new') {
      row.getCell(2).font = { color: { argb: 'FF1D4ED8' }, bold: true }
    } else if (insight.kind === 'warning') {
      row.getCell(2).font = { color: { argb: 'FFB45309' }, bold: true }
    }
    row.getCell(3).alignment = { wrapText: true, vertical: 'top' }
  }

  sheet.autoFilter = {
    from: { row: headerRow.number, column: 1 },
    to: { row: headerRow.number + insights.length, column: 3 },
  }
}

async function addRawDataSheet(
  workbook: ExcelJS.Workbook,
  report: ReportResponse,
): Promise<number> {
  const { headers, rows } = await loadRawRecords(report.datasetId, report.fileId)
  if (rows.length === 0) return 0

  const sheet = workbook.addWorksheet('Raw Data', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })

  sheet.columns = headers.map((h) => ({
    header: h,
    key: h,
    width: Math.min(50, Math.max(12, h.length + 4)),
  }))

  for (const row of rows) {
    sheet.addRow(row)
  }

  styleHeaderRow(sheet.getRow(1))

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: rows.length + 1, column: headers.length },
  }

  return rows.length
}

// ---------------------------------------------------------------------------
// XLSX
// ---------------------------------------------------------------------------
async function generateXlsx(
  report: ReportResponse,
  options: ExportOptions = {},
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Secutel Data Insights Platform'
  workbook.created = new Date()
  const isComp = isComparisonReport(report)
  const includeRawData = options.includeRawData ?? true
  const includeInsights = options.includeInsights ?? true

  const counts = countFiltered(report, isComp)

  // ---- Summary sheet ----
  const summarySheet = workbook.addWorksheet('Summary', {
    properties: { defaultColWidth: 32 },
  })
  summarySheet.columns = [{ width: 28 }, { width: 60 }]

  const summaryRows: Array<[string, unknown]> = [
    ['Report', report.reportName],
    ['Report Type', report.reportType],
    ['Dataset ID', report.datasetId],
    ['File ID', report.fileId],
    ['Source Records', report.sourceRecords],
    ['Categories shown', counts.kept],
    ['Zero-value categories excluded', counts.removed],
    ['Cleaning Mode', report.cleaningMode ?? 'CLEAN'],
    ['Generated', new Date().toISOString()],
  ]
  for (const [field, value] of summaryRows) {
    const row = summarySheet.addRow([field, value])
    row.getCell(1).font = { bold: true }
  }

  // ---- Key Findings sheet ----
  if (includeInsights) {
    const insights = generateInsights(report)
    addInsightsSheet(workbook, insights)
  }

  // ---- Analysis sheet (filtered) ----
  const analysisSheet = workbook.addWorksheet('Analysis')

  if (isComp) {
    analysisSheet.columns = [
      { header: 'Analysis', key: 'analysis', width: 24 },
      { header: 'Dimension', key: 'dimension', width: 45 },
      { header: 'Current Week', key: 'current', width: 16 },
      { header: 'Previous Week', key: 'previous', width: 16 },
    ]
    for (const a of report.analyses) {
      for (const r of filterVisibleRows(a.rows, true)) {
        analysisSheet.addRow({
          analysis: a.analysisName,
          dimension: r.dimension,
          current: r.value,
          previous: r.secondaryValue ?? 0,
        })
      }
    }
  } else {
    analysisSheet.columns = [
      { header: 'Analysis', key: 'analysis', width: 24 },
      { header: 'Dimension', key: 'dimension', width: 45 },
      { header: 'Value', key: 'value', width: 16 },
    ]
    for (const a of report.analyses) {
      for (const r of filterVisibleRows(a.rows, false)) {
        analysisSheet.addRow({
          analysis: a.analysisName,
          dimension: r.dimension,
          value: r.value,
        })
      }
    }
  }

  styleHeaderRow(analysisSheet.getRow(1))

  // ---- Charts sheet (filtered) ----
  const chartsSheet = workbook.addWorksheet('Charts')
  chartsSheet.getColumn(1).width = 18

  const primary = report.analyses[0]
  const primaryRows = primary
    ? filterVisibleRows(primary.rows, isComp)
    : []

  if (primary && primaryRows.length > 0) {
    try {
      const [barPng, piePng] = await Promise.all([
        renderHorizontalBarPng(primaryRows, {
          title: `${primary.analysisName} — Top ${Math.min(15, primaryRows.length)} categories`,
          width: 900,
          height: 520,
          forceComparison: isComp,
        } as Parameters<typeof renderHorizontalBarPng>[1]),
        renderPiePng(primaryRows, {
          title: `${primary.analysisName} distribution`,
          width: 900,
          height: 520,
        }),
      ])

      const barImageId = workbook.addImage({
        buffer: barPng as unknown as ExcelJS.Buffer,
        extension: 'png',
      })
      const pieImageId = workbook.addImage({
        buffer: piePng as unknown as ExcelJS.Buffer,
        extension: 'png',
      })

      chartsSheet.addImage(barImageId, {
        tl: { col: 0, row: 0 },
        ext: { width: 900, height: 520 },
      })
      chartsSheet.addImage(pieImageId, {
        tl: { col: 0, row: 28 },
        ext: { width: 900, height: 520 },
      })
    } catch (err) {
      chartsSheet.getCell('A1').value =
        'Charts could not be rendered: ' +
        (err instanceof Error ? err.message : 'unknown error')
    }
  } else {
    chartsSheet.getCell('A1').value = 'No chart data available for this report.'
  }

  // ---- Raw Data sheet (unfiltered — every source row) ----
  if (includeRawData) {
    await addRawDataSheet(workbook, report)
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(arrayBuffer)
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------
type PdfDoc = InstanceType<typeof PDFDocument>

function addInsightsSection(
  document: PdfDoc,
  insights: ReportInsight[],
  leftMargin: number,
  rightEdge: number,
): void {
  if (insights.length === 0) return

  document
    .font('Helvetica-Bold')
    .fontSize(16)
    .fillColor('#111111')
    .text('Key Findings')
  document.moveDown(0.3)
  document
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#666666')
    .text(
      `${insights.length} finding${insights.length === 1 ? '' : 's'} identified from this report`,
    )
  document.moveDown(0.8)

  let currentSection = ''

  for (const insight of insights) {
    if (insight.section !== currentSection) {
      currentSection = insight.section
      if (document.y > document.page.height - 120) document.addPage()
      document.moveDown(0.6)
      document
        .font('Helvetica-Bold')
        .fontSize(11)
        .fillColor('#333333')
        .text(currentSection)
      document.moveDown(0.2)
    }

    if (document.y > document.page.height - 80) document.addPage()

    const color =
      insight.kind === 'increase'
        ? '#B91C1C'
        : insight.kind === 'decrease' || insight.kind === 'resolved'
          ? '#15803D'
          : insight.kind === 'new'
            ? '#1D4ED8'
            : insight.kind === 'warning'
              ? '#B45309'
              : '#222222'

    document
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor(color)
      .text(`• ${insight.text}`, leftMargin, document.y, {
        width: rightEdge - leftMargin - 10,
        lineGap: 2,
      })
    document.moveDown(0.35)
  }

  document.moveDown(1)
}

function addRawDataAppendix(
  document: PdfDoc,
  report: ReportResponse,
  rawData: RawRecordSet,
  leftMargin: number,
  rightEdge: number,
): void {
  const { headers, rows } = rawData
  if (rows.length === 0) return

  document.addPage()
  document
    .font('Helvetica-Bold')
    .fontSize(16)
    .fillColor('#111111')
    .text('Appendix: Raw Source Data')
  document.moveDown(0.4)
  document
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#666666')
    .text(
      `${rows.length} records · dataset ${report.datasetId} · file ${report.fileId || '(all files)'}`,
    )
  document.moveDown(1)

  const maxCols = 6
  const cols = headers.slice(0, maxCols)
  const colWidth = (rightEdge - leftMargin) / Math.max(cols.length, 1)

  let rowY = document.y
  document.font('Helvetica-Bold').fontSize(7).fillColor('#333333')
  for (let i = 0; i < cols.length; i++) {
    const col = cols[i]
    if (!col) continue
    document.text(col.substring(0, 24), leftMargin + i * colWidth, rowY, {
      width: colWidth - 4,
      ellipsis: true,
      lineBreak: false,
    })
  }
  rowY += 12

  document
    .moveTo(leftMargin, rowY - 3)
    .lineTo(rightEdge, rowY - 3)
    .strokeColor('#cccccc')
    .stroke()

  document.font('Helvetica').fontSize(7).fillColor('#222222')
  for (const row of rows) {
    if (rowY > document.page.height - 60) {
      document.addPage()
      rowY = document.page.margins.top
    }
    for (let i = 0; i < cols.length; i++) {
      const col = cols[i]
      if (!col) continue
      const val = String(row[col] ?? '').substring(0, 40)
      document.text(val, leftMargin + i * colWidth, rowY, {
        width: colWidth - 4,
        ellipsis: true,
        lineBreak: false,
      })
    }
    rowY += 11
  }

  document.y = rowY + 8
  if (headers.length > maxCols) {
    document
      .font('Helvetica-Oblique')
      .fontSize(8)
      .fillColor('#888888')
      .text(
        `Showing first ${maxCols} of ${headers.length} columns. Full raw data is available in the Excel (.xlsx) export.`,
      )
  }
}

async function generatePdf(
  report: ReportResponse,
  options: ExportOptions = {},
): Promise<Buffer> {
  const includeRawData = options.includeRawData ?? true
  const rawData = includeRawData
    ? await loadRawRecords(report.datasetId, report.fileId)
    : null
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: 'A4',
      margin: 60,
      bufferPages: true,
    })

    const chunks: Buffer[] = []
    document.on('data', (chunk: Buffer) => chunks.push(chunk))
    document.on('end', () => resolve(Buffer.concat(chunks)))
    document.on('error', reject)

    const isComp = isComparisonReport(report)
    const includeRawData = options.includeRawData ?? true
    const includeInsights = options.includeInsights ?? true
    const pageWidth = document.page.width
    const leftMargin = 50
    const rightEdge = pageWidth - 50

    const logoPath = findLogoPath()
    if (logoPath) {
      try {
        document.image(logoPath, leftMargin, 40, { width: 120 })
      } catch { /* ignore */ }
    }

    document
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#666666')
      .text('Secutel Data Insights Platform', leftMargin, 45, {
        align: 'right',
        width: rightEdge - leftMargin,
      })

    document
      .moveTo(leftMargin, 85)
      .lineTo(rightEdge, 85)
      .strokeColor('#e5e7eb')
      .stroke()

    document.y = 105
    document
      .font('Helvetica-Bold')
      .fontSize(22)
      .fillColor('#111111')
      .text(report.reportName)
    document.moveDown(0.5)
    document
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#444444')
      .text(`Report type: ${report.reportType}`)
      .text(`Records: ${report.sourceRecords}`)
      .text(`Generated: ${new Date().toLocaleDateString()}`)

    document.moveDown(2)

    // ---- Key Findings (early — executive priority) ----
    if (includeInsights) {
      addInsightsSection(
        document,
        generateInsights(report),
        leftMargin,
        rightEdge,
      )
    }

    // ---- Analysis tables (filtered) ----
    for (const analysis of report.analyses) {
      const rows = filterVisibleRows(analysis.rows, isComp)
      if (rows.length === 0) continue

      if (document.y > document.page.height - 120) document.addPage()

      document
        .font('Helvetica-Bold')
        .fontSize(14)
        .fillColor('#111111')
        .text(analysis.analysisName)
      document.moveDown(0.5)

      const tableTop = document.y

      document.font('Helvetica-Bold').fontSize(9).fillColor('#333333')
      document.text('Dimension', leftMargin, tableTop, { width: 250 })

      if (isComp) {
        document.text('Current', 320, tableTop, { width: 80, align: 'right' })
        document.text('Previous', 420, tableTop, { width: 80, align: 'right' })
      } else {
        document.text('Value', 420, tableTop, { width: 80, align: 'right' })
      }
      document.moveDown(0.5)
      document
        .moveTo(leftMargin, document.y)
        .lineTo(rightEdge, document.y)
        .strokeColor('#cccccc')
        .stroke()
      document.moveDown(0.5)

      document.font('Helvetica').fontSize(9).fillColor('#222222')
      for (const row of rows) {
        if (document.y > document.page.height - 60) document.addPage()

        const y = document.y
        document.text(row.dimension, leftMargin, y, { width: 250 })

        if (isComp) {
          document.text(String(row.value), 320, y, {
            width: 80,
            align: 'right',
          })
          document.text(String(row.secondaryValue ?? 0), 420, y, {
            width: 80,
            align: 'right',
          })
        } else {
          document.text(String(row.value), 420, y, {
            width: 80,
            align: 'right',
          })
        }
        document.moveDown(0.8)
      }
      document.moveDown(1.5)
    }

    // ---- Raw Data appendix (unfiltered) ----
    if (includeRawData) {
      if (rawData) addRawDataAppendix(document, report, rawData, leftMargin, rightEdge)
    }

    // Footer
    const range = document.bufferedPageRange()
    for (let i = range.start; i < range.start + range.count; i++) {
      document.switchToPage(i)
      document
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#888888')
        .text(
          `Page ${i + 1} of ${range.count}`,
          leftMargin,
          document.page.height - 30,
          { align: 'right', width: rightEdge - leftMargin },
        )
    }

    document.end()
  })
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export async function exportReport(
  report: ReportResponse,
  format: ExportFormat,
  options: ExportOptions = {},
): Promise<ExportResult> {
  switch (format) {
    case 'csv':
      return {
        buffer: generateCsv(report),
        filename: buildFilename(report, 'csv'),
        contentType: 'text/csv; charset=utf-8',
      }
    case 'csv-raw':
      return {
        buffer: await generateRawCsv(report),
        filename: buildFilename(report, 'csv-raw'),
        contentType: 'text/csv; charset=utf-8',
      }
    case 'xlsx':
      return {
        buffer: await generateXlsx(report, options),
        filename: buildFilename(report, 'xlsx'),
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }
    case 'pdf':
      return {
        buffer: await generatePdf(report, options),
        filename: buildFilename(report, 'pdf'),
        contentType: 'application/pdf',
      }
    default:
      throw new Error(`Unsupported export format: ${format}`)
  }
}