import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {
  classifySectionKind,
  escapeHtml,
  extractContactLinks,
  inferFontFromName,
  summarizeSectionItems,
  type CvImportResult,
  type ImportedSectionPreview,
} from '@/utils/cvImporter'
import { colorDistance, isDarkColor, isNeutralColor } from '@/utils/pageTheme'

GlobalWorkerOptions.workerSrc = `${pdfWorkerUrl}?v=2`

interface PdfSpan {
  text: string
  x: number
  y: number
  width: number
  fontSize: number
  fontName: string
  page: number
}

interface PdfLine {
  page: number
  y: number
  x: number
  endX: number
  fontSize: number
  fontName: string
  text: string
}

const BULLET_PREFIX_RE = /^(?:[•●▪▫◦‣⁃\-–—*✓✔]|o\s|\d+[.)])\s+/

function stripIconGlyphs(str: string): string {
  return str
    .replace(/[\uE000-\uF8FF\uFFFD]/g, '')
    .replace(/\s+/g, ' ')
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`
}

function quantizeChannel(v: number): number {
  return Math.min(255, Math.round(v / 16) * 16)
}

function sampleCanvasColors(
  canvas: HTMLCanvasElement,
  gutterRatio: number | null,
): {
  bgColor: string
  primaryColor: string
  palette: string[]
  isMonochrome: boolean
  sidebarBgColor?: string
  sidebarTextColor?: string
  headerBgColor?: string
  headerTextColor?: string
} {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    return { bgColor: '#ffffff', primaryColor: '#111827', palette: [], isMonochrome: true }
  }
  const { width, height } = canvas
  const data = ctx.getImageData(0, 0, width, height).data

  function pixelHex(px: number, py: number): string {
    const x = Math.max(0, Math.min(width - 1, Math.floor(px)))
    const y = Math.max(0, Math.min(height - 1, Math.floor(py)))
    const idx = (y * width + x) * 4
    return rgbToHex(data[idx] ?? 255, data[idx + 1] ?? 255, data[idx + 2] ?? 255)
  }

  function dominantColorInRect(x0: number, y0: number, x1: number, y1: number, step = 6): { hex: string; ratio: number } | null {
    const counts = new Map<string, number>()
    let total = 0
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(height, Math.floor(y1)); y += step) {
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(width, Math.floor(x1)); x += step) {
        const hex = pixelHex(x, y)
        const qHex = rgbToHex(
          quantizeChannel(parseInt(hex.slice(1, 3), 16)),
          quantizeChannel(parseInt(hex.slice(3, 5), 16)),
          quantizeChannel(parseInt(hex.slice(5, 7), 16)),
        )
        counts.set(qHex, (counts.get(qHex) ?? 0) + 1)
        total++
      }
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
    if (!top || !total) return null
    return { hex: top[0], ratio: top[1] / total }
  }

  // Sample bottom/outer margins for main page background
  const marginSamples = [
    pixelHex(6, height - 8),
    pixelHex(width - 8, height - 8),
    pixelHex(width * 0.5, height - 8),
    pixelHex(width - 8, height * 0.5),
    pixelHex(6, height * 0.5),
  ]
  const bgCounts = new Map<string, number>()
  for (const hex of marginSamples) {
    bgCounts.set(hex, (bgCounts.get(hex) ?? 0) + 1)
  }
  const bgColor = [...bgCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '#ffffff'

  // Detect colored top header banner (top 18% of page 1)
  let headerBgColor: string | undefined
  let headerTextColor: string | undefined
  const topBand = dominantColorInRect(width * 0.08, height * 0.02, width * 0.92, height * 0.16, 8)
  if (topBand && topBand.ratio > 0.42 && colorDistance(topBand.hex, bgColor) > 36) {
    headerBgColor = topBand.hex
    headerTextColor = isDarkColor(headerBgColor) ? '#ffffff' : '#18181b'
  }

  // Sample non-neutral accent colors across the page
  const accentCounts = new Map<string, number>()
  const stepX = Math.max(2, Math.floor(width / 140))
  const stepY = Math.max(2, Math.floor(height / 180))

  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const idx = (y * width + x) * 4
      const a = data[idx + 3] ?? 255
      if (a < 200) continue
      const r = quantizeChannel(data[idx] ?? 0)
      const g = quantizeChannel(data[idx + 1] ?? 0)
      const b = quantizeChannel(data[idx + 2] ?? 0)
      const hex = rgbToHex(r, g, b)
      if (isNeutralColor(hex)) continue
      let merged = false
      for (const [existing, count] of accentCounts) {
        if (colorDistance(existing, hex) < 42) {
          accentCounts.set(existing, count + 1)
          merged = true
          break
        }
      }
      if (!merged) accentCounts.set(hex, 1)
    }
  }

  const palette = [...accentCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([hex]) => hex)
    .slice(0, 6)

  const isMonochrome = palette.length === 0 && !headerBgColor
  const primaryColor = palette[0] || headerBgColor || '#111827'

  // Detect colored sidebar if 2-column layout (check left or right column)
  let sidebarBgColor: string | undefined
  let sidebarTextColor: string | undefined
  if (gutterRatio !== null) {
    const checkSide = gutterRatio <= 0.5
      ? dominantColorInRect(10, height * 0.2, width * gutterRatio * 0.85, height * 0.88, 8)
      : dominantColorInRect(width * (gutterRatio + 0.05), height * 0.2, width - 10, height * 0.88, 8)
    if (checkSide && checkSide.ratio > 0.35 && colorDistance(checkSide.hex, bgColor) > 36) {
      sidebarBgColor = checkSide.hex
      sidebarTextColor = isDarkColor(sidebarBgColor) ? '#ffffff' : '#18181b'
    }
  }

  return {
    bgColor,
    primaryColor,
    palette,
    isMonochrome,
    sidebarBgColor,
    sidebarTextColor,
    headerBgColor,
    headerTextColor,
  }
}

function groupSpansIntoLines(spans: PdfSpan[]): PdfLine[] {
  if (!spans.length) return []
  const sorted = [...spans].sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page
    if (Math.abs(b.y - a.y) > Math.max(3, Math.min(a.fontSize, b.fontSize) * 0.45)) {
      return b.y - a.y
    }
    return a.x - b.x
  })

  const lines: PdfLine[] = []
  let bucket: PdfSpan[] = []

  function flushBucket() {
    if (!bucket.length) return
    bucket.sort((a, b) => a.x - b.x)
    let text = ''
    let prevEnd = bucket[0]!.x
    for (let i = 0; i < bucket.length; i++) {
      const s = bucket[i]!
      if (i > 0 && s.x - prevEnd > Math.max(2, s.fontSize * 0.25) && !text.endsWith(' ')) {
        text += ' '
      }
      text += s.text
      prevEnd = Math.max(prevEnd, s.x + s.width)
    }
    const clean = stripIconGlyphs(text).trim()
    if (clean) {
      const avgFont = bucket.reduce((sum, s) => sum + s.fontSize, 0) / bucket.length
      lines.push({
        page: bucket[0]!.page,
        y: bucket[0]!.y,
        x: bucket[0]!.x,
        endX: prevEnd,
        fontSize: avgFont,
        fontName: bucket[0]!.fontName,
        text: clean,
      })
    }
    bucket = []
  }

  for (const span of sorted) {
    if (!bucket.length) {
      bucket.push(span)
      continue
    }
    const ref = bucket[0]!
    const tol = Math.max(3, Math.min(ref.fontSize, span.fontSize) * 0.45)
    if (span.page === ref.page && Math.abs(span.y - ref.y) <= tol) {
      bucket.push(span)
    } else {
      flushBucket()
      bucket.push(span)
    }
  }
  flushBucket()

  return lines
}

function detectTwoColumnGutter(spansPage1: PdfSpan[], pageWidth: number): number | null {
  if (spansPage1.length < 15 || pageWidth <= 0) return null
  const bins = 40
  const counts = new Array<number>(bins).fill(0)

  for (const s of spansPage1) {
    if (s.fontSize > 18) continue
    const startBin = Math.max(0, Math.min(bins - 1, Math.floor((s.x / pageWidth) * bins)))
    const endBin = Math.max(startBin, Math.min(bins - 1, Math.floor(((s.x + s.width) / pageWidth) * bins)))
    if (endBin - startBin > 16) continue
    for (let b = startBin; b <= endBin; b++) {
      counts[b] = (counts[b] ?? 0) + 1
    }
  }

  // Check both left-sidebar [22%, 48%] and right-sidebar [52%, 78%]
  const ranges: Array<[number, number]> = [
    [Math.floor(bins * 0.22), Math.floor(bins * 0.48)],
    [Math.floor(bins * 0.52), Math.floor(bins * 0.78)],
  ]
  const maxPeak = Math.max(...counts)
  let bestCandidate: { ratio: number; score: number } | null = null

  for (const [minBin, maxBin] of ranges) {
    let bestBin = -1
    let bestCount = Infinity
    for (let b = minBin; b <= maxBin; b++) {
      const c = counts[b] ?? 0
      if (c < bestCount) {
        bestCount = c
        bestBin = b
      }
    }
    if (bestBin < 0) continue
    const leftMass = counts.slice(0, bestBin).reduce((s, v) => s + v, 0)
    const rightMass = counts.slice(bestBin + 1).reduce((s, v) => s + v, 0)
    if (leftMass >= 12 && rightMass >= 12 && bestCount <= Math.max(2, maxPeak * 0.14)) {
      if (!bestCandidate || bestCount < bestCandidate.score) {
        bestCandidate = { ratio: (bestBin + 0.5) / bins, score: bestCount }
      }
    }
  }

  return bestCandidate ? bestCandidate.ratio : null
}

function isLikelySectionHeading(line: PdfLine, bodySize: number): boolean {
  const t = line.text.trim()
  if (!t || t.length > 65 || BULLET_PREFIX_RE.test(t)) return false
  if (extractContactLinks(t).length > 0 && t.length < 55) return false

  const kind = classifySectionKind(t)
  if (kind !== 'generic' && t.split(/\s+/).length <= 6) return true

  const isBold = /bold|black|semibold|heavy|demi/i.test(line.fontName)
  const isUpper = t === t.toUpperCase() && /[A-ZÀ-Ỹ]/.test(t) && t.length >= 3
  if (line.fontSize >= bodySize * 1.18 && (isBold || isUpper || t.split(/\s+/).length <= 5)) return true
  if (isUpper && isBold && t.split(/\s+/).length <= 6) return true
  return false
}

function buildSectionsFromLines(
  lines: PdfLine[],
  bodySize: number,
  column: 'full' | 'left' | 'right',
  prefix: string,
  allowHeroBanner: boolean,
): ImportedSectionPreview[] {
  if (!lines.length) return []

  const sections: ImportedSectionPreview[] = []
  let current: ImportedSectionPreview | null = null
  let pendingList: string[] = []
  let pendingParagraphLines: string[] = []
  let lastLineY: number | null = null
  let lastLinePage: number | null = null
  let inBulletContinuation = false

  function flushParagraph() {
    if (!pendingParagraphLines.length || !current) return
    const merged = pendingParagraphLines.join(' ').replace(/\s+/g, ' ').trim()
    if (merged) {
      current.items.push({
        type: 'text',
        html: `<p>${escapeHtml(merged)}</p>`,
        fontSizePx: Math.max(12, Math.min(18, Math.round(bodySize * 1.25))),
      })
    }
    pendingParagraphLines = []
  }

  function flushList() {
    if (!pendingList.length || !current) return
    current.items.push({ type: 'list', items: [...pendingList] })
    pendingList = []
    inBulletContinuation = false
  }

  function flushSection() {
    flushParagraph()
    flushList()
    if (!current || !current.items.length) return
    current.previewText = summarizeSectionItems(current.items)
    sections.push(current)
    current = null
    lastLineY = null
    lastLinePage = null
  }

  function ensureSection(defaultTitle: string, kind: ImportedSectionPreview['kind'] = 'generic') {
    if (!current) {
      current = {
        id: `${prefix}-${sections.length + 1}`,
        title: defaultTitle,
        kind,
        column,
        included: true,
        items: [],
        previewText: '',
      }
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const text = line.text.trim()
    if (!text) continue

    const samePage = lastLinePage === line.page
    const yGap = samePage && lastLineY !== null ? lastLineY - line.y : Infinity
    const isTightWrap = yGap > 0 && yGap <= Math.max(18, bodySize * 1.75)

    // Hero name detection on top lines
    if (allowHeroBanner && i <= 2 && line.fontSize >= bodySize * 1.5 && !current) {
      current = {
        id: `${prefix}-${sections.length + 1}`,
        title: text,
        kind: 'hero',
        column,
        included: true,
        items: [{ type: 'heading', level: 'h1', text, fontSizePx: Math.max(22, Math.min(38, Math.round(line.fontSize * 1.3))) }],
        previewText: '',
      }
      lastLineY = line.y
      lastLinePage = line.page
      continue
    }

    if (isLikelySectionHeading(line, bodySize)) {
      flushSection()
      const kind = classifySectionKind(text)
      current = {
        id: `${prefix}-${sections.length + 1}`,
        title: text,
        kind,
        column,
        included: true,
        items: [],
        previewText: '',
      }
      lastLineY = line.y
      lastLinePage = line.page
      continue
    }

    ensureSection(column === 'left' ? 'Thông tin cá nhân' : 'Giới thiệu', column === 'left' ? 'contact' : 'hero')

    if (BULLET_PREFIX_RE.test(text)) {
      flushParagraph()
      pendingList.push(text.replace(BULLET_PREFIX_RE, '').trim())
      inBulletContinuation = true
      lastLineY = line.y
      lastLinePage = line.page
      continue
    }

    const links = extractContactLinks(text)
    if (links.length && (current!.kind === 'contact' || current!.kind === 'hero' || text.length < 95)) {
      flushParagraph()
      flushList()
      const prev = current!.items.at(-1)
      if (prev?.type === 'links') {
        prev.items.push(...links)
      } else {
        current!.items.push({ type: 'links', items: links })
      }
      lastLineY = line.y
      lastLinePage = line.page
      continue
    }

    // Skill tokens split by comma / pipe / bullet inside skills section
    if (current!.kind === 'skills' && /[,|•/]/.test(text) && text.length < 140) {
      flushParagraph()
      flushList()
      const tokens = text
        .split(/[,|•]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 1 && t.length <= 32)
      if (tokens.length >= 2) {
        current!.items.push({ type: 'badges', items: tokens, accent: true })
        lastLineY = line.y
        lastLinePage = line.page
        continue
      }
    }

    const isBold = /bold|semibold|demi|medium/i.test(line.fontName)
    if (isBold && text.length < 85 && current!.kind !== 'hero' && !inBulletContinuation) {
      flushParagraph()
      flushList()
      current!.items.push({ type: 'heading', level: 'h3', text })
      lastLineY = line.y
      lastLinePage = line.page
      continue
    }

    if (current!.kind === 'hero' && i <= 3 && line.fontSize >= bodySize * 1.1) {
      flushParagraph()
      flushList()
      current!.items.push({ type: 'heading', level: 'h2', text, accent: true })
      lastLineY = line.y
      lastLinePage = line.page
      continue
    }

    // Merge wrapped bullet continuation lines
    if (inBulletContinuation && pendingList.length && isTightWrap && !isBold) {
      pendingList[pendingList.length - 1] = `${pendingList[pendingList.length - 1]} ${text}`
      lastLineY = line.y
      lastLinePage = line.page
      continue
    }

    flushList()

    // Merge wrapped paragraph lines!
    if (pendingParagraphLines.length && isTightWrap && !isBold) {
      pendingParagraphLines.push(text)
    } else {
      flushParagraph()
      pendingParagraphLines.push(text)
    }

    lastLineY = line.y
    lastLinePage = line.page
  }

  flushSection()
  return sections
}

export async function parsePdfCv(file: File): Promise<CvImportResult> {
  const warnings: string[] = []
  const buffer = await file.arrayBuffer()
  const loadingTask = getDocument({ data: buffer })
  const pdf = await loadingTask.promise

  const maxPages = Math.min(5, pdf.numPages)
  if (pdf.numPages > 5) {
    warnings.push(`File PDF có ${pdf.numPages} trang — hệ thống chỉ phân tích 5 trang đầu tiên.`)
  }

  const allSpans: PdfSpan[] = []
  let page1Width = 595
  let page1Height = 842
  let page1Canvas: HTMLCanvasElement | null = null

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p)
    const viewport = page.getViewport({ scale: 1 })
    if (p === 1) {
      page1Width = viewport.width
      page1Height = viewport.height
      const renderViewport = page.getViewport({ scale: 0.75 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.floor(renderViewport.width))
      canvas.height = Math.max(1, Math.floor(renderViewport.height))
      const ctx = canvas.getContext('2d')
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport: renderViewport, canvas }).promise
        page1Canvas = canvas
      }
    }

    const textContent = await page.getTextContent()
    const styles = (textContent.styles ?? {}) as Record<string, { fontFamily?: string }>
    for (const rawItem of textContent.items) {
      if (!('str' in rawItem)) continue
      const str = stripIconGlyphs(rawItem.str)
      if (!str.trim()) continue
      const tr = rawItem.transform
      const fontSize = Math.max(6, Math.hypot(tr[0] ?? 0, tr[1] ?? 0) || rawItem.height || 10)
      const styleFamily = styles[rawItem.fontName]?.fontFamily || ''
      allSpans.push({
        text: str,
        x: tr[4] ?? 0,
        y: tr[5] ?? 0,
        width: rawItem.width || str.length * fontSize * 0.45,
        fontSize,
        fontName: styleFamily ? `${rawItem.fontName} ${styleFamily}` : (rawItem.fontName || ''),
        page: p,
      })
    }
  }

  const totalChars = allSpans.reduce((sum, s) => sum + s.text.trim().length, 0)
  if (totalChars < 20) {
    warnings.push(
      'File PDF này có thể là ảnh scan (không có lớp chữ chọn được). Vui lòng dùng PDF xuất từ Word/TopCV/Canva hoặc nhập từ file HTML.',
    )
    const visual: ReturnType<typeof sampleCanvasColors> = page1Canvas
      ? sampleCanvasColors(page1Canvas, null)
      : { bgColor: '#ffffff', primaryColor: '#111827', palette: [], isMonochrome: true }
    return {
      sourceType: 'pdf',
      fileName: file.name,
      layout: 'single-column',
      colors: {
        primaryColor: visual.primaryColor,
        bgColor: visual.bgColor,
        cardBgColor: '#ffffff',
        textColor: '#18181b',
        mutedColor: '#52525b',
        palette: visual.palette,
      },
      sections: [],
      warnings,
    }
  }

  const sizeCounts = new Map<number, number>()
  const fontCounts = new Map<string, number>()
  for (const s of allSpans) {
    const rounded = Math.round(s.fontSize)
    sizeCounts.set(rounded, (sizeCounts.get(rounded) ?? 0) + s.text.length)
    if (s.fontName) {
      fontCounts.set(s.fontName, (fontCounts.get(s.fontName) ?? 0) + s.text.length)
    }
  }
  const bodySize = [...sizeCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 10
  const topFontName = [...fontCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
  const detectedFont = inferFontFromName(topFontName)

  const page1Spans = allSpans.filter((s) => s.page === 1)
  const gutterRatio = detectTwoColumnGutter(page1Spans, page1Width)
  const visual: ReturnType<typeof sampleCanvasColors> = page1Canvas
    ? sampleCanvasColors(page1Canvas, gutterRatio)
    : { bgColor: '#ffffff', primaryColor: '#111827', palette: [], isMonochrome: true }

  let layout: 'single-column' | 'two-column' = 'single-column'
  let colWidths: [number, number] | undefined
  const sections: ImportedSectionPreview[] = []

  if (gutterRatio !== null) {
    layout = 'two-column'
    const splitX = page1Width * gutterRatio
    const leftPct = Math.max(24, Math.min(76, Math.round(gutterRatio * 100)))
    colWidths = [leftPct, 100 - leftPct]

    const bannerYThreshold = page1Height * 0.78
    const topBannerSpans = allSpans.filter(
      (s) => s.page === 1 && s.y >= bannerYThreshold && ((s.x < splitX && s.x + s.width > splitX + 30) || s.fontSize >= bodySize * 1.55),
    )
    const bannerMinY = topBannerSpans.length
      ? Math.min(...topBannerSpans.map((s) => s.y)) - 4
      : Infinity

    const headerSpans = allSpans.filter((s) => s.page === 1 && s.y >= bannerMinY)
    const bodySpans = allSpans.filter((s) => !(s.page === 1 && s.y >= bannerMinY))

    const leftSpans = bodySpans.filter((s) => s.x + s.width * 0.35 < splitX)
    const rightSpans = bodySpans.filter((s) => s.x + s.width * 0.35 >= splitX)

    const headerLines = groupSpansIntoLines(headerSpans)
    const leftLines = groupSpansIntoLines(leftSpans)
    const rightLines = groupSpansIntoLines(rightSpans)

    if (headerLines.length) {
      sections.push(...buildSectionsFromLines(headerLines, bodySize, 'full', 'pdf-top', true))
    }
    sections.push(...buildSectionsFromLines(leftLines, bodySize, 'left', 'pdf-left', !headerLines.length))
    sections.push(...buildSectionsFromLines(rightLines, bodySize, 'right', 'pdf-right', !headerLines.length && !leftLines.length))
  } else {
    const allLines = groupSpansIntoLines(allSpans)
    sections.push(...buildSectionsFromLines(allLines, bodySize, 'full', 'pdf-sec', true))
  }

  return {
    sourceType: 'pdf',
    fileName: file.name,
    layout,
    colWidths,
    detectedFont,
    colors: {
      primaryColor: visual.primaryColor,
      bgColor: visual.bgColor,
      cardBgColor: '#ffffff',
      textColor: '#18181b',
      mutedColor: '#52525b',
      sidebarBgColor: visual.sidebarBgColor,
      sidebarTextColor: visual.sidebarTextColor,
      headerBgColor: visual.headerBgColor,
      headerTextColor: visual.headerTextColor,
      palette: visual.palette,
    },
    sections,
    warnings,
  }
}

export async function extractPdfPayloadForAi(
  file: File,
  maxPages = 3,
): Promise<{
  pageImages: string[]
  rawText: string
  colorHints: Record<string, unknown>
}> {
  const buffer = await file.arrayBuffer()
  const pdf = await getDocument({ data: buffer }).promise
  const pagesToRead = Math.min(maxPages, pdf.numPages)

  const pageImages: string[] = []
  const textChunks: string[] = []
  const fontCounts = new Map<string, number>()
  let colorHints: Record<string, unknown> = {}

  for (let p = 1; p <= pagesToRead; p++) {
    const page = await pdf.getPage(p)
    const viewport = page.getViewport({ scale: 1.35 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    const ctx = canvas.getContext('2d')
    if (ctx) {
      await page.render({ canvasContext: ctx, viewport, canvas }).promise
      pageImages.push(canvas.toDataURL('image/jpeg', 0.82))
      if (p === 1) {
        const sampled = sampleCanvasColors(canvas, null)
        colorHints = {
          bgColor: sampled.bgColor,
          isMonochrome: sampled.isMonochrome,
          primaryColor: sampled.primaryColor,
          ...(sampled.headerBgColor ? { headerBgColor: sampled.headerBgColor } : {}),
          palette: sampled.palette,
        }
      }
    }

    const textContent = await page.getTextContent()
    const styles = (textContent.styles ?? {}) as Record<string, { fontFamily?: string }>
    const spans: PdfSpan[] = []
    for (const rawItem of textContent.items) {
      if (!('str' in rawItem)) continue
      const str = stripIconGlyphs(rawItem.str)
      if (!str.trim()) continue
      const tr = rawItem.transform
      const fontSize = Math.max(6, Math.hypot(tr[0] ?? 0, tr[1] ?? 0) || rawItem.height || 10)
      const styleFamily = styles[rawItem.fontName]?.fontFamily || ''
      const combinedFont = styleFamily ? `${rawItem.fontName} ${styleFamily}` : (rawItem.fontName || '')
      if (combinedFont) {
        fontCounts.set(combinedFont, (fontCounts.get(combinedFont) ?? 0) + str.trim().length)
      }
      spans.push({
        text: str,
        x: tr[4] ?? 0,
        y: tr[5] ?? 0,
        width: rawItem.width || str.length * fontSize * 0.45,
        fontSize,
        fontName: combinedFont,
        page: p,
      })
    }
    const lines = groupSpansIntoLines(spans)
    if (lines.length) {
      textChunks.push(`--- PAGE ${p} ---\n` + lines.map((l) => l.text).join('\n'))
    }
  }

  const topFontName = [...fontCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
  const detectedFont = inferFontFromName(topFontName)
  if (detectedFont) {
    colorHints.detectedFont = detectedFont
  }

  return {
    pageImages,
    rawText: textChunks.join('\n\n').slice(0, 100_000),
    colorHints,
  }
}
