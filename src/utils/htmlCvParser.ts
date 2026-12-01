import {
  classifySectionKind,
  escapeHtml,
  extractContactLinks,
  inferFontFromName,
  summarizeSectionItems,
  type CvImportResult,
  type ImportedBlockItem,
  type ImportedSectionPreview,
} from '@/utils/cvImporter'
import { colorDistance, isDarkColor, isNeutralColor, normalizeHex } from '@/utils/pageTheme'
import { mapFontAwesomeClassesToIconName } from '@/utils/iconLoader'

function sanitizeHtmlForIframe(rawHtml: string): { html: string; warnings: string[] } {
  const warnings: string[] = []
  const parser = new DOMParser()
  const doc = parser.parseFromString(rawHtml, 'text/html')

  for (const tag of ['script', 'noscript', 'iframe', 'object', 'embed', 'applet', 'base']) {
    doc.querySelectorAll(tag).forEach((el) => el.remove())
  }
  doc.querySelectorAll('meta[http-equiv]').forEach((el) => el.remove())

  let skippedLocalImgs = 0
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      const val = attr.value.trim()
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name)
      } else if ((name === 'href' || name === 'src' || name === 'action') && /^javascript:/i.test(val)) {
        el.removeAttribute(attr.name)
      }
    }
    if (el.tagName.toLowerCase() === 'img') {
      const src = el.getAttribute('src')?.trim() || ''
      if (src && !/^(https?:\/\/|\/api\/files\/)/i.test(src)) {
        skippedLocalImgs++
        el.removeAttribute('src')
      }
    }
  })

  if (skippedLocalImgs > 0) {
    warnings.push(
      `Đã bỏ qua ${skippedLocalImgs} ảnh cục bộ/base64 trong HTML (chỉ giữ ảnh có URL https:// hoặc đã tải lên).`,
    )
  }

  const serialized = `<!doctype html><html>${doc.documentElement.innerHTML}</html>`
  return { html: serialized, warnings }
}

function addColorScore(scores: Map<string, number>, raw: string | undefined | null, weight: number) {
  const hex = normalizeHex(raw)
  if (!hex || isNeutralColor(hex)) return
  for (const [existing, score] of scores) {
    if (colorDistance(existing, hex) < 34) {
      scores.set(existing, score + weight)
      return
    }
  }
  scores.set(hex, weight)
}

function topPaletteColors(scores: Map<string, number>): string[] {
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([hex]) => hex)
    .slice(0, 6)
}

function isElementVisible(el: Element, win: Window): boolean {
  const style = win.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
  const rect = el.getBoundingClientRect()
  return rect.width > 2 && rect.height > 2
}

function serializeInlineRichHtml(el: Element, win: Window): string {
  const parts: string[] = []
  function walk(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(escapeHtml(node.textContent || ''))
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const child = node as Element
    const tag = child.tagName.toLowerCase()
    if (tag === 'br') {
      parts.push('<br>')
      return
    }
    if (['script', 'style', 'svg'].includes(tag)) return
    const faIcon = (tag === 'i' || tag === 'span')
      ? mapFontAwesomeClassesToIconName(child.getAttribute('class') || '')
      : null
    if (faIcon) {
      parts.push(`<span data-inline-icon="${escapeHtml(faIcon)}"></span>`)
      return
    }

    const st = win.getComputedStyle(child)
    const fw = parseInt(st.fontWeight, 10) || 400
    const isBold = tag === 'strong' || tag === 'b' || fw >= 600
    const isItalic = tag === 'em' || tag === 'i' || st.fontStyle === 'italic'
    const isUnderline = tag === 'u' || st.textDecorationLine.includes('underline')
    const color = normalizeHex(st.color)

    let open = ''
    let close = ''
    if (tag === 'a') {
      const href = child.getAttribute('href')?.trim()
      if (href && /^(https?:\/\/|mailto:|tel:|#)/i.test(href)) {
        open += `<a href="${escapeHtml(href)}">`
        close = `</a>${close}`
      }
    }
    if (isBold) { open += '<strong>'; close = `</strong>${close}` }
    if (isItalic) { open += '<em>'; close = `</em>${close}` }
    if (isUnderline) { open += '<u>'; close = `</u>${close}` }
    if (color && !isNeutralColor(color)) {
      open += `<span style="color: ${color}">`
      close = `</span>${close}`
    }

    parts.push(open)
    for (const c of Array.from(child.childNodes)) {
      walk(c)
    }
    parts.push(close)
  }

  for (const c of Array.from(el.childNodes)) {
    walk(c)
  }
  return parts.join('').replace(/\s+/g, ' ').trim()
}

function isHeadingElement(el: Element, win: Window, bodyFontSize: number): 'h1' | 'h2' | 'h3' | null {
  const tag = el.tagName.toLowerCase()
  if (tag === 'h1') return 'h1'
  if (tag === 'h2') return 'h2'
  if (tag === 'h3' || tag === 'h4') return 'h3'

  const text = (el.textContent || '').replace(/\s+/g, ' ').trim()
  if (!text || text.length > 90 || el.children.length > 2) return null
  const style = win.getComputedStyle(el)
  const fs = parseFloat(style.fontSize) || bodyFontSize
  const fw = parseInt(style.fontWeight, 10) || 400
  if (fs >= bodyFontSize * 1.6) return 'h1'
  if (fs >= bodyFontSize * 1.25 && fw >= 600) return 'h2'
  if (fw >= 700 && text.length <= 55 && el.querySelector('ul, ol, p, div') === null) {
    const isUpper = text === text.toUpperCase() && /[A-ZÀ-Ỹ]/.test(text)
    if (isUpper || fs >= bodyFontSize * 1.08) return 'h2'
  }
  return null
}

function isBadgeLikeContainer(el: Element, win: Window): string[] | null {
  const children = [...el.children].filter((child) => isElementVisible(child, win))
  if (children.length < 2 || children.length > 24) return null
  const items: string[] = []
  for (const child of children) {
    if (child.children.length > 2) return null
    const text = (child.textContent || '').replace(/\s+/g, ' ').trim()
    if (!text || text.length > 36) return null
    const st = win.getComputedStyle(child)
    const hasPillStyle =
      !!normalizeHex(st.backgroundColor) ||
      parseFloat(st.borderTopWidth) > 0 ||
      parseFloat(st.borderRadius) >= 4 ||
      st.display === 'inline-block' ||
      st.display === 'inline-flex'
    if (!hasPillStyle) return null
    items.push(text)
  }
  return items.length >= 2 ? items : null
}

function extractItemsFromContainer(
  root: Element,
  win: Window,
  bodyFontSize: number,
  primaryHex: string,
): ImportedBlockItem[] {
  const items: ImportedBlockItem[] = []
  const visited = new Set<Element>()

  function walk(node: Element) {
    if (visited.has(node) || !isElementVisible(node, win)) return
    const tag = node.tagName.toLowerCase()
    if (['script', 'style', 'svg', 'button', 'nav'].includes(tag)) return

    if (tag === 'img') {
      const src = node.getAttribute('src')?.trim()
      if (src && /^(https?:\/\/|\/api\/files\/)/i.test(src)) {
        visited.add(node)
        items.push({ type: 'image', src, alt: node.getAttribute('alt') || undefined })
      }
      return
    }

    if (tag === 'ul' || tag === 'ol') {
      visited.add(node)
      const listItems = [...node.querySelectorAll(':scope > li')]
        .map((li) => (li.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
      if (listItems.length) items.push({ type: 'list', items: listItems })
      return
    }

    const badgeTokens = isBadgeLikeContainer(node, win)
    if (badgeTokens) {
      visited.add(node)
      items.push({ type: 'badges', items: badgeTokens, accent: true })
      return
    }

    const headingLevel = isHeadingElement(node, win, bodyFontSize)
    if (headingLevel) {
      visited.add(node)
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim()
      if (text) {
        const st = win.getComputedStyle(node)
        const color = normalizeHex(st.color) || undefined
        const accent = !!color && colorDistance(color, primaryHex) < 60
        const fs = Math.round(parseFloat(st.fontSize) || bodyFontSize)
        items.push({ type: 'heading', level: headingLevel, text, accent, fontSizePx: fs, color })
      }
      return
    }

    if (tag === 'a') {
      const href = node.getAttribute('href')?.trim() || ''
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim()
      if (href && text && /^(https?:\/\/|mailto:|tel:)/i.test(href)) {
        visited.add(node)
        const prev = items.at(-1)
        const icon = href.startsWith('mailto:')
          ? 'mail'
          : href.startsWith('tel:')
            ? 'phone'
            : href.includes('github.com')
              ? 'github'
              : href.includes('linkedin.com')
                ? 'linkedin'
                : 'external-link'
        if (prev?.type === 'links') {
          prev.items.push({ label: text.slice(0, 42), href, icon })
        } else {
          items.push({ type: 'links', items: [{ label: text.slice(0, 42), href, icon }] })
        }
        return
      }
    }

    const childElements = [...node.children].filter((c) => isElementVisible(c, win))
    if (!childElements.length || ['p', 'blockquote'].includes(tag)) {
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim()
      if (text) {
        visited.add(node)
        const links = extractContactLinks(text)
        if (links.length && text.length < 140 && !/[.!?]\s+\w+/.test(text)) {
          items.push({ type: 'links', items: links })
        } else {
          const rich = serializeInlineRichHtml(node, win) || escapeHtml(text)
          const st = win.getComputedStyle(node)
          const fs = Math.round(parseFloat(st.fontSize) || bodyFontSize)
          const color = normalizeHex(st.color) || undefined
          items.push({ type: 'text', html: `<p>${rich}</p>`, fontSizePx: fs, color })
        }
      }
      return
    }

    for (const child of childElements) {
      walk(child)
    }
  }

  walk(root)
  return items
}

function groupItemsIntoSections(
  items: ImportedBlockItem[],
  column: 'full' | 'left' | 'right',
  prefix: string,
): ImportedSectionPreview[] {
  const sections: ImportedSectionPreview[] = []
  let current: ImportedSectionPreview | null = null

  function flushCurrent() {
    if (!current || !current.items.length) return
    current.previewText = summarizeSectionItems(current.items)
    sections.push(current)
    current = null
  }

  for (const item of items) {
    if (item.type === 'heading' && (item.level === 'h1' || item.level === 'h2')) {
      flushCurrent()
      const kind = item.level === 'h1' ? 'hero' : classifySectionKind(item.text)
      current = {
        id: `${prefix}-${sections.length + 1}`,
        title: item.text,
        kind,
        column,
        included: true,
        items: item.level === 'h1' ? [item] : [],
        previewText: '',
      }
      continue
    }

    if (!current) {
      current = {
        id: `${prefix}-${sections.length + 1}`,
        title: column === 'left' ? 'Thông tin & Kỹ năng' : 'Giới thiệu',
        kind: column === 'left' ? 'contact' : 'hero',
        column,
        included: true,
        items: [],
        previewText: '',
      }
    }
    current.items.push(item)
  }

  flushCurrent()
  return sections
}

export async function parseHtmlCv(rawHtml: string, fileName?: string): Promise<CvImportResult> {
  const { html, warnings } = sanitizeHtmlForIframe(rawHtml)

  const iframe = document.createElement('iframe')
  iframe.setAttribute('sandbox', 'allow-same-origin')
  iframe.style.position = 'fixed'
  iframe.style.left = '-9999px'
  iframe.style.top = '0'
  iframe.style.width = '1024px'
  iframe.style.height = '1400px'
  iframe.style.opacity = '0'
  iframe.style.pointerEvents = 'none'
  iframe.srcdoc = html

  document.body.appendChild(iframe)

  try {
    await new Promise<void>((resolve) => {
      const done = () => resolve()
      iframe.addEventListener('load', done, { once: true })
      setTimeout(done, 400)
    })
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

    const doc = iframe.contentDocument
    const win = iframe.contentWindow
    if (!doc || !win || !doc.body) {
      throw new Error('Không thể đọc nội dung HTML.')
    }

    const bodyStyle = win.getComputedStyle(doc.body)
    const htmlStyle = win.getComputedStyle(doc.documentElement)
    const bodyFontSize = parseFloat(bodyStyle.fontSize) || 14
    const detectedFont = inferFontFromName(bodyStyle.fontFamily)

    const bgColor =
      normalizeHex(bodyStyle.backgroundColor) ||
      normalizeHex(htmlStyle.backgroundColor) ||
      '#f6f4ef'
    const textColor = normalizeHex(bodyStyle.color) || '#18181b'

    const colorScores = new Map<string, number>()
    let cardBgColor = '#ffffff'

    const allElements = [...doc.body.querySelectorAll('*')].slice(0, 600)
    for (const el of allElements) {
      if (!isElementVisible(el, win)) continue
      const st = win.getComputedStyle(el)
      const tag = el.tagName.toLowerCase()
      const weight =
        tag === 'h1' || tag === 'h2' ? 5 :
        tag === 'a' || tag === 'button' ? 4 :
        tag === 'svg' ? 3 : 2
      addColorScore(colorScores, st.color, weight)
      addColorScore(colorScores, st.backgroundColor, weight + 2)
      addColorScore(colorScores, st.borderTopColor, 1)

      const bgHex = normalizeHex(st.backgroundColor)
      if (bgHex && !isDarkColor(bgHex) && bgHex !== bgColor && el.getBoundingClientRect().width > 240) {
        cardBgColor = bgHex
      }
    }

    const palette = topPaletteColors(colorScores)
    const primaryColor = palette[0] || '#1d4ed8'

    let layoutContainer: Element | null = null
    function findTwoColumns(parent: Element): [Element, Element] | null {
      const children = [...parent.children].filter((c) => isElementVisible(c, win!))
      if (children.length === 2) {
        const r0 = children[0]!.getBoundingClientRect()
        const r1 = children[1]!.getBoundingClientRect()
        const verticalOverlap = Math.min(r0.bottom, r1.bottom) - Math.max(r0.top, r1.top)
        const sideBySide =
          r0.right <= r1.left + 28 &&
          r0.width >= 140 &&
          r1.width >= 200 &&
          verticalOverlap >= Math.min(r0.height, r1.height) * 0.45
        if (sideBySide) return [children[0]!, children[1]!]
      }
      if (children.length === 1) {
        return findTwoColumns(children[0]!)
      }
      return null
    }

    const twoCols = findTwoColumns(doc.body)
    let layout: 'single-column' | 'two-column' = 'single-column'
    let colWidths: [number, number] | undefined
    let sidebarBgColor: string | undefined
    let sidebarTextColor: string | undefined
    let headerBgColor: string | undefined
    let headerTextColor: string | undefined
    const sections: ImportedSectionPreview[] = []

    if (twoCols) {
      layout = 'two-column'
      const [leftEl, rightEl] = twoCols
      layoutContainer = leftEl.parentElement
      const lw = leftEl.getBoundingClientRect().width
      const rw = rightEl.getBoundingClientRect().width
      const total = Math.max(1, lw + rw)
      const leftPct = Math.max(22, Math.min(78, Math.round((lw / total) * 100)))
      colWidths = [leftPct, 100 - leftPct]

      const leftBg = normalizeHex(win.getComputedStyle(leftEl).backgroundColor)
      if (leftBg && leftBg !== bgColor) {
        sidebarBgColor = leftBg
        sidebarTextColor = normalizeHex(win.getComputedStyle(leftEl).color) || (isDarkColor(leftBg) ? '#ffffff' : '#18181b')
      }

      if (layoutContainer && layoutContainer.parentElement) {
        const parentChildren = [...layoutContainer.parentElement.children].filter((c) => isElementVisible(c, win))
        for (const sib of parentChildren) {
          if (sib === layoutContainer) break
          const sibBg = normalizeHex(win.getComputedStyle(sib).backgroundColor)
          if (sibBg && sibBg !== bgColor) {
            headerBgColor = sibBg
            headerTextColor = normalizeHex(win.getComputedStyle(sib).color) || (isDarkColor(sibBg) ? '#ffffff' : '#18181b')
          }
          const topItems = extractItemsFromContainer(sib, win, bodyFontSize, primaryColor)
          sections.push(...groupItemsIntoSections(topItems, 'full', 'top'))
        }
      }

      const leftItems = extractItemsFromContainer(leftEl, win, bodyFontSize, primaryColor)
      const rightItems = extractItemsFromContainer(rightEl, win, bodyFontSize, primaryColor)
      sections.push(...groupItemsIntoSections(leftItems, 'left', 'left'))
      sections.push(...groupItemsIntoSections(rightItems, 'right', 'right'))
    } else {
      const mainItems = extractItemsFromContainer(doc.body, win, bodyFontSize, primaryColor)
      sections.push(...groupItemsIntoSections(mainItems, 'full', 'sec'))
    }

    if (!sections.length) {
      const plainText = (doc.body.textContent || '').replace(/\s+/g, ' ').trim()
      if (plainText) {
        sections.push({
          id: 'sec-1',
          title: 'Nội dung CV',
          kind: 'generic',
          column: 'full',
          included: true,
          items: [{ type: 'text', html: `<p>${escapeHtml(plainText)}</p>` }],
          previewText: plainText.slice(0, 140),
        })
      } else {
        warnings.push('Không tìm thấy nội dung văn bản nào trong file HTML này.')
      }
    }

    return {
      sourceType: 'html',
      fileName,
      layout,
      colWidths,
      detectedFont,
      colors: {
        primaryColor,
        bgColor,
        cardBgColor,
        textColor,
        mutedColor: '#52525b',
        sidebarBgColor,
        sidebarTextColor,
        headerBgColor,
        headerTextColor,
        palette: palette.length ? palette : [primaryColor],
      },
      sections,
      warnings,
    }
  } finally {
    iframe.remove()
  }
}
