import fs from 'node:fs'
import path from 'node:path'

import ExcelJS from 'exceljs'
import PDFDocument from 'pdfkit'

import type { ReportResponse } from './report.types.js'
import {
  renderHorizontalBarPng,
  renderPiePng,
} from './chart-render.service.js'

export type ExportFormat = 'pdf' | 'xlsx' | 'csv'

export type ExportResult = {
  buffer: Buffer
  filename: string
  contentType: string
}

// ---------------------------------------------------------------------------
// Asset lookup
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
    } catch {
      // ignore
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Filename
// ---------------------------------------------------------------------------

function buildFilename(report: ReportResponse, format: ExportFormat) {
  const safeName = report.reportName
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()

  return `${safeName || 'sdip_report'}.${format}`
}

function buildRows(report: ReportResponse) {
  return report.analyses.flatMap((analysis) =>
    analysis.rows.map((row) => ({
      Analysis: analysis.analysisName,
      Dimension: row.dimension,
      Value: row.value,
    })),
  )
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function generateCsv(report: ReportResponse): Buffer {
  const rows = buildRows(report)
  const headers = ['Analysis', 'Dimension', 'Value']

  const escapeCsv = (value: unknown) => {
    const text = String(value ?? '')
    if (
      text.includes(',') ||
      text.includes('"') ||
      text.includes('\n') ||
      text.includes('\r')
    ) {
      return `"${text.replace(/"/g, '""')}"`
    }
    return text
  }

  const lines = [
    headers.join(','),
    ...rows.map((row) =>
      [
        escapeCsv(row.Analysis),
        escapeCsv(row.Dimension),
        escapeCsv(row.Value),
      ].join(','),
    ),
  ]

  return Buffer.from(lines.join('\r\n'), 'utf8')
}

// ---------------------------------------------------------------------------
// XLSX — three sheets: Summary, Analysis, Charts
//
// The Charts sheet embeds two rendered PNGs (horizontal bar + donut) so the
// exported workbook carries the same visuals as the report preview.
// ---------------------------------------------------------------------------

async function generateXlsx(report: ReportResponse): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Secutel Data Insights Platform'
  workbook.created = new Date()

  // ---- Summary sheet ----
  const summarySheet = workbook.addWorksheet('Summary', {
    properties: { defaultColWidth: 32 },
  })
  summarySheet.columns = [
    { key: 'field', width: 28 },
    { key: 'value', width: 56 },
  ]

  const summaryRows: Array<{ field: string; value: unknown }> = [
    { field: 'Report', value: report.reportName },
    { field: 'Report Type', value: report.reportType },
    { field: 'Dataset ID', value: report.datasetId },
    { field: 'Source File ID', value: report.fileId },
    { field: 'Source Records', value: report.sourceRecords },
    { field: 'Cleaning Mode', value: report.cleaningMode ?? 'CLEAN' },
    { field: 'Generated', value: new Date().toISOString() },
  ]

  for (const row of summaryRows) {
    summarySheet.addRow(row)
  }

  // Bold the field column
  summarySheet.getColumn('field').font = { bold: true }

  // ---- Analysis sheet ----
  const analysisSheet = workbook.addWorksheet('Analysis')
  analysisSheet.columns = [
    { header: 'Analysis', key: 'Analysis', width: 24 },
    { header: 'Dimension', key: 'Dimension', width: 60 },
    { header: 'Value', key: 'Value', width: 14 },
  ]
  analysisSheet.addRows(buildRows(report))

  // Bold the header row
  analysisSheet.getRow(1).font = { bold: true }

  // ---- Charts sheet ----
  const chartsSheet = workbook.addWorksheet('Charts')
  chartsSheet.getColumn(1).width = 18

  const primary = report.analyses[0]

  if (primary && primary.rows.length > 0) {
    const [barPng, piePng] = await Promise.all([
      renderHorizontalBarPng(primary.rows, {
        title: `${primary.analysisName} — Top ${Math.min(15, primary.rows.length)} categories`,
        width: 900,
        height: 520,
      }),
      renderPiePng(primary.rows, {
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

    // Anchor the bar chart at A1 (top-left of Charts sheet)
    chartsSheet.addImage(barImageId, {
      tl: { col: 0, row: 0 },
      ext: { width: 900, height: 520 },
    })

    // Stack the pie chart below the bar chart
    chartsSheet.addImage(pieImageId, {
      tl: { col: 0, row: 28 },
      ext: { width: 900, height: 520 },
    })
  } else {
    chartsSheet.getCell('A1').value =
      'No chart data available for this report.'
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(arrayBuffer)
}

// ---------------------------------------------------------------------------
// PDF — logo top-left, page counter footer, content in between
// ---------------------------------------------------------------------------

function generatePdf(report: ReportResponse): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: 'A4',
      margin: 60,
      bufferPages: true,
      info: {
        Title: report.reportName || 'SDIP Report',
        Author: 'Secutel Technologies',
        Subject: `${report.reportType} — ${report.sourceRecords} records`,
        Creator: 'Secutel Data Insights Platform',
      },
    })

    const chunks: Buffer[] = []
    document.on('data', (chunk: Buffer) => chunks.push(chunk))
    document.on('end', () => resolve(Buffer.concat(chunks)))
    document.on('error', reject)

    const pageWidth = document.page.width
    const pageHeight = document.page.height
    const leftMargin = 60
    const rightEdge = pageWidth - 60

    // -----------------------------------------------------------------
    // Cover header — logo on the left, platform line on the right
    // -----------------------------------------------------------------
    const headerY = 44

    const logoPath = findLogoPath()
    if (logoPath) {
      try {
        document.image(logoPath, leftMargin, headerY, { width: 130 })
      } catch {
        // logo missing/invalid — continue without it
      }
    } else {
      document
        .font('Helvetica-Bold')
        .fontSize(14)
        .fillColor('#e11d48')
        .text('SECUTEL', leftMargin, headerY + 6)
    }

    document
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#666666')
      .text('Secutel Data Insights Platform', leftMargin, headerY + 6, {
        align: 'right',
        width: rightEdge - leftMargin,
      })

    // Divider line under header
    document
      .moveTo(leftMargin, headerY + 52)
      .lineTo(rightEdge, headerY + 52)
      .strokeColor('#e5e7eb')
      .lineWidth(0.7)
      .stroke()

    // Start content below header
    document.y = headerY + 78

    // -----------------------------------------------------------------
    // Cover content
    // -----------------------------------------------------------------
    document
      .font('Helvetica-Bold')
      .fontSize(24)
      .fillColor('#111111')
      .text(report.reportName || 'SDIP Report')

    document.moveDown(0.4)

    document
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#444444')
      .text(`Report type: ${report.reportType}`)
      .text(`Dataset: ${report.datasetId}`)
      .text(`Source file: ${report.fileId}`)
      .text(`Records: ${report.sourceRecords}`)
      .text(`Cleaning mode: ${report.cleaningMode ?? 'CLEAN'}`)
      .text(`Generated: ${new Date().toISOString().slice(0, 10)}`)

    document.moveDown(1.5)

    // -----------------------------------------------------------------
    // Analyses
    // -----------------------------------------------------------------
    for (const analysis of report.analyses) {
      document
        .font('Helvetica-Bold')
        .fontSize(15)
        .fillColor('#111111')
        .text(analysis.analysisName)

      document
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#666666')
        .text(
          `${analysis.dimension} · ${analysis.aggregation} · Total ${analysis.total}`,
        )

      document.moveDown(0.6)

      for (const row of analysis.rows) {
        // Page break if we're running out of room (leave space for footer)
        if (document.y > pageHeight - 100) {
          document.addPage()
        }

        const y = document.y
        document
          .font('Helvetica')
          .fontSize(9)
          .fillColor('#222222')
          .text(row.dimension, leftMargin, y, {
            width: rightEdge - leftMargin - 80,
            continued: false,
          })

        document
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#111111')
          .text(
            String(row.value),
            rightEdge - 70,
            y,
            { width: 70, align: 'right' },
          )
      }

      document.moveDown(1.2)
    }

    // -----------------------------------------------------------------
    // Footer — "Page X of Y" on every buffered page
    // -----------------------------------------------------------------
    const range = document.bufferedPageRange()
    const totalPages = range.count

    for (let i = range.start; i < range.start + totalPages; i++) {
      document.switchToPage(i)
      const pageIndex = i - range.start + 1
      const footerY = document.page.height - 42

      document
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#888888')
        .text(
          'Generated by Secutel Data Insights Platform',
          leftMargin,
          footerY,
          { width: rightEdge - leftMargin, align: 'left', lineBreak: false },
        )

      document
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#888888')
        .text(
          `Page ${pageIndex} of ${totalPages}`,
          leftMargin,
          footerY,
          { width: rightEdge - leftMargin, align: 'right', lineBreak: false },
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
): Promise<ExportResult> {
  switch (format) {
    case 'csv':
      return {
        buffer: generateCsv(report),
        filename: buildFilename(report, 'csv'),
        contentType: 'text/csv; charset=utf-8',
      }

    case 'xlsx':
      return {
        buffer: await generateXlsx(report),
        filename: buildFilename(report, 'xlsx'),
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }

    case 'pdf':
      return {
        buffer: await generatePdf(report),
        filename: buildFilename(report, 'pdf'),
        contentType: 'application/pdf',
      }

    default:
      throw new Error(`Unsupported export format: ${format}`)
  }
}