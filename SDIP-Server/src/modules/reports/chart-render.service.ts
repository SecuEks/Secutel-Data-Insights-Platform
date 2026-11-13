import sharp from 'sharp'

// ---------------------------------------------------------------------------
// Server-side chart rendering
// ---------------------------------------------------------------------------

const COLOR_PALETTE = [
  '#e11d48', // System Red
  '#3b82f6', // System Blue
  '#a1a1aa',
  '#71717a',
  '#f59e0b',
  '#0ea5e9',
  '#84cc16',
  '#a855f7',
  '#14b8a6',
  '#f97316',
  '#06b6d4',
  '#8b5cf6',
]

export type ChartRow = {
  dimension: string
  value: number
  secondaryValue?: number
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

// ---------------------------------------------------------------------------
// Horizontal bar chart (handles single and comparison modes)
// ---------------------------------------------------------------------------

export async function renderHorizontalBarPng(
  rows: ChartRow[],
  options: {
    title?: string
    width?: number
    height?: number
    maxRows?: number
  } = {},
): Promise<Buffer> {
  const topRows = rows.slice(0, options.maxRows ?? 15)
  const width = options.width ?? 900
  const height = options.height ?? 520

  // Check if we have comparison data
  const isComparison = topRows.some(r => r.secondaryValue !== undefined && r.secondaryValue > 0)

  const paddingTop = 56
  const paddingBottom = isComparison ? 80 : 48 // Make room for legend if comparing
  const paddingLeft = 260
  const paddingRight = 90

  const chartWidth = width - paddingLeft - paddingRight
  const chartHeight = height - paddingTop - paddingBottom
  const rowCount = Math.max(topRows.length, 1)
  const rowHeight = chartHeight / rowCount

  const maxValue = Math.max(1, ...topRows.map((r) => Math.max(r.value, r.secondaryValue || 0)))

  const tickCount = 4
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) =>
    Math.round((maxValue * i) / tickCount),
  )

  const barsSvg = topRows
    .map((row, index) => {
      const rowTop = paddingTop + index * rowHeight
      const label = escapeXml(truncate(row.dimension, 46))
      
      // Y-position for the label (centered on the row)
      const labelY = rowTop + rowHeight / 2 + 4

      let bars = ''
      
      if (isComparison) {
        // Two bars: Current (Red) and Previous (Blue)
        const barHeight = (rowHeight * 0.7) / 2 - 2 // Split height in half, minus gap
        const y1 = rowTop + rowHeight * 0.15
        const y2 = y1 + barHeight + 2

        const width1 = (row.value / maxValue) * chartWidth
        const width2 = ((row.secondaryValue || 0) / maxValue) * chartWidth

        // Current Week
        bars += `
          <rect x="${paddingLeft}" y="${y1}" width="${width1}" height="${barHeight}" fill="#e11d48" rx="2" />
          <text x="${paddingLeft + width1 + 8}" y="${y1 + barHeight / 2 + 3}" font-family="Arial, sans-serif" font-size="10" fill="#3f3f46">${row.value}</text>
        `
        // Previous Week
        bars += `
          <rect x="${paddingLeft}" y="${y2}" width="${width2}" height="${barHeight}" fill="#3b82f6" rx="2" />
          <text x="${paddingLeft + width2 + 8}" y="${y2 + barHeight / 2 + 3}" font-family="Arial, sans-serif" font-size="10" fill="#3f3f46">${row.secondaryValue || 0}</text>
        `
      } else {
        // Single bar
        const barHeight = rowHeight * 0.7
        const y = rowTop + rowHeight * 0.15
        const barWidth = (row.value / maxValue) * chartWidth
        
        bars += `
          <rect x="${paddingLeft}" y="${y}" width="${barWidth}" height="${barHeight}" fill="#e11d48" rx="3" />
          <text x="${paddingLeft + barWidth + 8}" y="${y + barHeight / 2 + 4}" font-family="Arial, sans-serif" font-size="12" fill="#3f3f46">${row.value}</text>
        `
      }

      return `
        <text x="${paddingLeft - 12}" y="${labelY}" text-anchor="end" font-family="Arial, sans-serif" font-size="12" fill="#3f3f46">
          ${label}
        </text>
        ${bars}
      `
    })
    .join('')

  const ticksSvg = ticks
    .map((tick, i) => {
      const x = paddingLeft + (i / tickCount) * chartWidth
      return `
        <line x1="${x}" y1="${paddingTop}" x2="${x}" y2="${height - paddingBottom}" stroke="#e4e4e7" stroke-dasharray="2,3" />
        <text x="${x}" y="${height - paddingBottom + 20}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#71717a">${tick}</text>
      `
    })
    .join('')

  // Legend
  const legendSvg = isComparison ? `
    <g transform="translate(${width / 2 - 120}, ${height - 30})">
      <rect x="0" y="-10" width="12" height="12" fill="#e11d48" rx="2" />
      <text x="20" y="0" font-family="Arial, sans-serif" font-size="12" fill="#3f3f46">Current Week</text>
      <rect x="130" y="-10" width="12" height="12" fill="#3b82f6" rx="2" />
      <text x="150" y="0" font-family="Arial, sans-serif" font-size="12" fill="#3f3f46">Previous Week</text>
    </g>
  ` : ''

  const titleSvg = options.title
    ? `<text x="${width / 2}" y="32" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="600" fill="#18181b">${escapeXml(options.title)}</text>`
    : ''

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="100%" height="100%" fill="#ffffff" />
      ${titleSvg}
      ${ticksSvg}
      ${barsSvg}
      ${legendSvg}
    </svg>
  `

  return sharp(Buffer.from(svg)).png().toBuffer()
}

// ---------------------------------------------------------------------------
// Donut chart with legend (Only uses primary value, ignores secondary)
// ---------------------------------------------------------------------------

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function donutSlicePath(cx: number, cy: number, outerR: number, innerR: number, startAngle: number, endAngle: number): string {
  const startOuter = polarToCartesian(cx, cy, outerR, startAngle)
  const endOuter = polarToCartesian(cx, cy, outerR, endAngle)
  const startInner = polarToCartesian(cx, cy, innerR, endAngle)
  const endInner = polarToCartesian(cx, cy, innerR, startAngle)
  const largeArc = endAngle - startAngle > 180 ? 1 : 0

  return [
    `M ${startOuter.x},${startOuter.y}`,
    `A ${outerR},${outerR} 0 ${largeArc},1 ${endOuter.x},${endOuter.y}`,
    `L ${startInner.x},${startInner.y}`,
    `A ${innerR},${innerR} 0 ${largeArc},0 ${endInner.x},${endInner.y}`,
    'Z',
  ].join(' ')
}

export async function renderPiePng(
  rows: ChartRow[],
  options: { title?: string; width?: number; height?: number; maxRows?: number } = {},
): Promise<Buffer> {
  const topRows = rows.slice(0, options.maxRows ?? 12)
  const width = options.width ?? 900
  const height = options.height ?? 520
  const total = topRows.reduce((s, r) => s + r.value, 0) || 1

  const pieCx = width * 0.32
  const pieCy = height / 2 + 10
  const outerRadius = Math.min(height, width) * 0.32
  const innerRadius = outerRadius * 0.58

  let angle = 0
  const slices = topRows.map((row, index) => {
    const slice = (row.value / total) * 360
    const start = angle
    const end = angle + slice
    angle = end
    return {
      path: donutSlicePath(pieCx, pieCy, outerRadius, innerRadius, start, end),
      color: COLOR_PALETTE[index % COLOR_PALETTE.length],
    }
  })

  const slicesSvg = slices.map(s => `<path d="${s.path}" fill="${s.color}" stroke="#ffffff" stroke-width="2" />`).join('')

  const legendX = width * 0.62
  const legendY = 110
  const legendLineHeight = 26
  const legendMaxPerColumn = Math.ceil(topRows.length / 2)

  const legendSvg = topRows.map((row, i) => {
      const column = Math.floor(i / legendMaxPerColumn)
      const rowInColumn = i % legendMaxPerColumn
      const x = legendX + column * 200
      const y = legendY + rowInColumn * legendLineHeight
      const color = COLOR_PALETTE[i % COLOR_PALETTE.length]
      const label = escapeXml(truncate(row.dimension, 20))
      const valueText = row.value.toLocaleString('en-ZA')
      return `
        <rect x="${x}" y="${y - 10}" width="12" height="12" fill="${color}" rx="2" />
        <text x="${x + 20}" y="${y}" font-family="Arial, sans-serif" font-size="12" fill="#3f3f46">${label}</text>
        <text x="${x + 180}" y="${y}" text-anchor="end" font-family="Arial, sans-serif" font-size="12" fill="#18181b" font-weight="600">${valueText}</text>
      `
    }).join('')

  const titleSvg = options.title ? `<text x="${width / 2}" y="32" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="600" fill="#18181b">${escapeXml(options.title)}</text>` : ''

  const centerSvg = `
    <text x="${pieCx}" y="${pieCy - 6}" text-anchor="middle" font-family="Arial, sans-serif" font-size="28" font-weight="600" fill="#18181b">${total.toLocaleString('en-ZA')}</text>
    <text x="${pieCx}" y="${pieCy + 20}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#71717a">total</text>
  `

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="100%" height="100%" fill="#ffffff" />
      ${titleSvg}
      ${slicesSvg}
      ${centerSvg}
      ${legendSvg}
    </svg>
  `

  return sharp(Buffer.from(svg)).png().toBuffer()
}