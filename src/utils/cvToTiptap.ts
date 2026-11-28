import type { JSONContent } from '@tiptap/core'
import { htmlToTiptapBlocks } from '@/editor/documentUtils'
import type { CvImportApplyOptions, CvImportResult, ImportedSectionPreview } from '@/utils/cvImporter'
import { deriveAccentTints, isDarkColor, mixHex, normalizeHex } from '@/utils/pageTheme'

function textNode(text: string, marks?: JSONContent['marks']): JSONContent {
  return marks?.length ? { type: 'text', text, marks } : { type: 'text', text }
}

function sectionItemsToTiptap(
  sec: ImportedSectionPreview,
  primary: string,
  isDarkSurface: boolean,
): JSONContent[] {
  const tints = deriveAccentTints(primary)
  const headingColor = isDarkSurface ? '#ffffff' : undefined
  const accentColor = isDarkSurface ? mixHex(primary, '#ffffff', 0.45) : tints.darkText
  const blocks: JSONContent[] = []

  const hasH1OrH2 = sec.items.some((item) => item.type === 'heading' && (item.level === 'h1' || item.level === 'h2'))
  if (sec.title && sec.kind !== 'hero' && !hasH1OrH2) {
    blocks.push({
      type: 'heading',
      attrs: { level: 2 },
      content: [
        textNode(sec.title, [
          {
            type: 'textStyle',
            attrs: { color: isDarkSurface ? '#ffffff' : tints.darkText },
          },
        ]),
      ],
    })
  }

  for (const item of sec.items) {
    if (item.type === 'heading') {
      const level = item.level === 'h1' ? 1 : item.level === 'h3' ? 3 : 2
      const color = item.color || (item.accent ? accentColor : headingColor)
      const marks: NonNullable<JSONContent['marks']> = []
      if (color || item.fontSizePx) {
        marks.push({
          type: 'textStyle',
          attrs: {
            ...(color ? { color } : {}),
            ...(item.fontSizePx ? { fontSize: `${item.fontSizePx}px` } : {}),
          },
        })
      }
      blocks.push({
        type: 'heading',
        attrs: { level },
        content: [textNode(item.text, marks.length ? marks : undefined)],
      })
    } else if (item.type === 'text') {
      const color = isDarkSurface ? '#e4e4e7' : item.color
      blocks.push(...htmlToTiptapBlocks(item.html, color, item.fontSizePx))
    } else if (item.type === 'list') {
      const listItems = item.items
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => ({
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [
                textNode(line, isDarkSurface ? [{ type: 'textStyle', attrs: { color: '#e4e4e7' } }] : undefined),
              ],
            },
          ],
        }))
      if (listItems.length) {
        blocks.push({ type: 'bulletList', content: listItems })
      }
    } else if (item.type === 'badges') {
      const tokens = item.items.map((t) => t.trim()).filter(Boolean).slice(0, 24)
      if (tokens.length) {
        blocks.push({
          type: 'badgeListBlock',
          attrs: isDarkSurface
            ? {
                items: tokens,
                bgColor: 'rgba(255,255,255,0.14)',
                textColor: '#ffffff',
                borderColor: 'rgba(255,255,255,0.28)',
              }
            : {
                items: tokens,
                bgColor: tints.softBg,
                textColor: tints.darkText,
                borderColor: tints.softBorder,
              },
        })
      }
    } else if (item.type === 'links') {
      const linkItems = item.items.slice(0, 8).map((l, idx) => ({
        label: l.label,
        href: l.href,
        variant: idx === 0 ? ('primary' as const) : ('outline' as const),
      }))
      if (linkItems.length) {
        blocks.push({
          type: 'linkButtonBlock',
          attrs: { items: linkItems, align: 'left', marginBottom: 10 },
        })
      }
    } else if (item.type === 'image') {
      blocks.push({
        type: 'image',
        attrs: { src: item.src, alt: item.alt || 'Image' },
      })
    }
  }

  return blocks
}

export function buildTiptapDocFromImport(
  result: CvImportResult,
  options: CvImportApplyOptions,
): JSONContent {
  const primary = normalizeHex(options.primaryColor) ?? '#1d4ed8'
  const selected = result.sections.filter((sec) => options.includeSectionIds.has(sec.id))
  const content: JSONContent[] = []

  const fullSections = selected.filter((s) => s.column === 'full')
  const leftSections = selected.filter((s) => s.column === 'left')
  const rightSections = selected.filter((s) => s.column === 'right')

  const heroSections = fullSections.filter((s) => s.kind === 'hero')
  const otherFullSections = fullSections.filter((s) => s.kind !== 'hero')

  for (const sec of heroSections) {
    const headerBg = normalizeHex(result.colors.headerBgColor)
    const isDarkHeader = headerBg ? isDarkColor(headerBg) : false
    const inner = sectionItemsToTiptap(sec, primary, isDarkHeader)
    if (headerBg) {
      content.push({
        type: 'boxBlock',
        attrs: {
          bgColor: headerBg,
          textColor: result.colors.headerTextColor || (isDarkHeader ? '#ffffff' : '#18181b'),
          borderColor: 'transparent',
          borderWidth: 0,
          radius: 12,
          paddingX: 24,
          paddingY: 20,
          marginBottom: 16,
        },
        content: inner.length ? inner : [{ type: 'paragraph' }],
      })
    } else {
      content.push(...inner)
    }
  }

  if (result.layout === 'two-column' && leftSections.length && rightSections.length) {
    const widths = result.colWidths ?? [34, 66]
    const sidebarBg = normalizeHex(options.sidebarBgColor)
    const leftDark = sidebarBg ? isDarkColor(sidebarBg) : false
    const leftContent = leftSections.flatMap((s) => sectionItemsToTiptap(s, primary, leftDark))
    const rightContent = rightSections.flatMap((s) => sectionItemsToTiptap(s, primary, false))

    content.push({
      type: 'columnsBlock',
      attrs: { widths: [widths[0], widths[1]], gap: 20, marginBottom: 16, stackMobile: true },
      content: [
        {
          type: 'columnCell',
          attrs: {
            bgColor: sidebarBg || '#f8fafc',
            textColor: leftDark ? '#ffffff' : '',
            borderColor: sidebarBg ? 'transparent' : '#e2e8f0',
            paddingX: 16,
            paddingY: 16,
            radius: 12,
          },
          content: leftContent.length ? leftContent : [{ type: 'paragraph' }],
        },
        {
          type: 'columnCell',
          attrs: {
            bgColor: 'transparent',
            textColor: '',
            borderColor: 'transparent',
            paddingX: 8,
            paddingY: 4,
            radius: 10,
          },
          content: rightContent.length ? rightContent : [{ type: 'paragraph' }],
        },
      ],
    })
  } else {
    for (const sec of [...leftSections, ...rightSections]) {
      content.push(...sectionItemsToTiptap(sec, primary, false))
    }
  }

  for (const sec of otherFullSections) {
    content.push(...sectionItemsToTiptap(sec, primary, false))
  }

  return {
    type: 'doc',
    content: content.length ? content : [{ type: 'paragraph' }],
  }
}
