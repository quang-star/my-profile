import type { BlockState, NodeAttrs, NodeTag } from '@/types/node'
import type { PageFontFamily } from '@/types/saas'
import { deriveAccentTints, isDarkColor, mixHex, normalizeHex } from '@/utils/pageTheme'

export type ImportedSectionKind =
  | 'hero'
  | 'contact'
  | 'summary'
  | 'experience'
  | 'education'
  | 'skills'
  | 'projects'
  | 'certificates'
  | 'generic'

export interface ExtractedColors {
  primaryColor: string
  bgColor: string
  cardBgColor: string
  textColor: string
  mutedColor: string
  sidebarBgColor?: string
  sidebarTextColor?: string
  headerBgColor?: string
  headerTextColor?: string
  palette: string[]
}

export type ImportedBlockItem =
  | { type: 'heading'; level: 'h1' | 'h2' | 'h3'; text: string; accent?: boolean; fontSizePx?: number; color?: string }
  | { type: 'text'; html: string; fontSizePx?: number; color?: string }
  | { type: 'list'; items: string[] }
  | { type: 'badges'; items: string[]; accent?: boolean }
  | { type: 'links'; items: { label: string; href: string; icon?: string }[] }
  | { type: 'image'; src: string; alt?: string }

export interface ImportedSectionPreview {
  id: string
  title: string
  kind: ImportedSectionKind
  column: 'full' | 'left' | 'right'
  included: boolean
  items: ImportedBlockItem[]
  previewText: string
}

export interface CvImportResult {
  sourceType: 'html' | 'pdf'
  fileName?: string
  layout: 'single-column' | 'two-column'
  colWidths?: [number, number]
  colors: ExtractedColors
  detectedFont?: PageFontFamily
  sections: ImportedSectionPreview[]
  warnings: string[]
}

export interface CvImportApplyOptions {
  primaryColor: string
  bgColor: string
  includeSectionIds: Set<string>
  sidebarBgColor?: string
  sidebarTextColor?: string
  targetLocale?: 'both' | 'vi' | 'en'
}

const SECTION_KEYWORDS: Array<{ kind: ImportedSectionKind; patterns: RegExp[] }> = [
  {
    kind: 'contact',
    patterns: [
      /(?<![\p{L}\p{N}])(liên hệ|thông tin cá nhân|thông tin liên hệ|contact|personal info|personal details)(?![\p{L}\p{N}])/iu,
    ],
  },
  {
    kind: 'summary',
    patterns: [
      /(?<![\p{L}\p{N}])(mục tiêu nghề nghiệp|mục tiêu|giới thiệu|tóm tắt|về tôi|about me|summary|profile|objective|career objective)(?![\p{L}\p{N}])/iu,
    ],
  },
  {
    kind: 'experience',
    patterns: [
      /(?<![\p{L}\p{N}])(kinh nghiệm làm việc|kinh nghiệm|quá trình công tác|hoạt động|experience|work experience|employment|career history)(?![\p{L}\p{N}])/iu,
    ],
  },
  {
    kind: 'education',
    patterns: [
      /(?<![\p{L}\p{N}])(học vấn|trình độ học vấn|education|academic|qualifications)(?![\p{L}\p{N}])/iu,
    ],
  },
  {
    kind: 'skills',
    patterns: [
      /(?<![\p{L}\p{N}])(kỹ năng|các kỹ năng|chuyên môn|công nghệ|ngôn ngữ|ngoại ngữ|skills|technical skills|core competencies|languages|tech stack)(?![\p{L}\p{N}])/iu,
    ],
  },
  {
    kind: 'projects',
    patterns: [
      /(?<![\p{L}\p{N}])(dự án|dự án nổi bật|sản phẩm|projects|key projects|portfolio)(?![\p{L}\p{N}])/iu,
    ],
  },
  {
    kind: 'certificates',
    patterns: [
      /(?<![\p{L}\p{N}])(chứng chỉ|giải thưởng|danh hiệu|sở thích|certifications|certificates|awards|honors|interests)(?![\p{L}\p{N}])/iu,
    ],
  },
]

export function classifySectionKind(title: string): ImportedSectionKind {
  const clean = title.trim()
  if (!clean) return 'generic'
  for (const entry of SECTION_KEYWORDS) {
    if (entry.patterns.some((re) => re.test(clean))) {
      return entry.kind
    }
  }
  return 'generic'
}

export function inferFontFromName(fontFamilyRaw: string | undefined | null): PageFontFamily | undefined {
  if (!fontFamilyRaw) return undefined
  const lower = fontFamilyRaw.toLowerCase()
  if (lower.includes('be vietnam')) return 'be-vietnam'
  if (lower.includes('roboto')) return 'roboto'
  if (lower.includes('merriweather')) return 'merriweather'
  if (lower.includes('times') || lower.includes('cmr') || lower.includes('roman')) return 'times'
  if (lower.includes('arial') || lower.includes('helvetica')) return 'arial'
  if (
    lower.includes('lora')
    || lower.includes('georgia')
    || lower.includes('garamond')
    || lower.includes('cambria')
    || lower.includes('palatino')
    || lower.includes('minion')
    || lower.includes('baskerville')
    || lower.includes('crimson')
    || (lower.includes('serif') && !lower.includes('sans'))
  ) {
    return 'lora'
  }
  if (lower.includes('jetbrains') || lower.includes('mono') || lower.includes('consolas') || lower.includes('courier')) return 'jetbrains'
  if (lower.includes('inter')) return 'inter'
  return undefined
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function extractContactLinks(text: string): Array<{ label: string; href: string; icon: string }> {
  const found: Array<{ label: string; href: string; icon: string }> = []
  const seen = new Set<string>()

  const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)
  for (const email of emailMatch ?? []) {
    const href = `mailto:${email}`
    if (!seen.has(href)) {
      seen.add(href)
      found.push({ label: email, href, icon: 'mail' })
    }
  }

  const urlMatch = text.match(/(?:https?:\/\/|www\.)[^\s,;<>()]+/gi)
  for (const rawUrl of urlMatch ?? []) {
    const clean = rawUrl.replace(/[.)]+$/, '')
    const href = clean.startsWith('http') ? clean : `https://${clean}`
    if (!seen.has(href)) {
      seen.add(href)
      const lower = href.toLowerCase()
      const icon = lower.includes('github.com')
        ? 'github'
        : lower.includes('linkedin.com')
          ? 'linkedin'
          : 'globe'
      const label = clean.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
      found.push({ label: label.slice(0, 42), href, icon })
    }
  }

  const phoneMatch = text.match(/(?:\+84|0)(?:[\s.-]?\d){8,10}\b/g)
  for (const phone of phoneMatch ?? []) {
    const digits = phone.replace(/[^\d+]/g, '')
    if (digits.length >= 9 && digits.length <= 13) {
      const href = `tel:${digits}`
      if (!seen.has(href)) {
        seen.add(href)
        found.push({ label: phone.trim(), href, icon: 'phone' })
      }
    }
  }

  return found
}

export function slugifyAnchor(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
}

function newImportedId(): string {
  const random = crypto.getRandomValues(new Uint32Array(3))
  return `imp-${Array.from(random, (v) => v.toString(36)).join('-')}`
}

function clampContent(value: string): string {
  return value.length > 18000 ? `${value.slice(0, 18000)}…` : value
}

export function summarizeSectionItems(items: ImportedBlockItem[]): string {
  const parts: string[] = []
  for (const item of items) {
    if (item.type === 'heading') parts.push(item.text)
    else if (item.type === 'text') parts.push(item.html.replace(/<[^>]+>/g, ' ').trim())
    else if (item.type === 'list') parts.push(item.items.join(' • '))
    else if (item.type === 'badges') parts.push(item.items.join(', '))
    else if (item.type === 'links') parts.push(item.items.map((l) => l.label).join(', '))
    if (parts.join(' ').length >= 160) break
  }
  const combined = parts.join(' — ').replace(/\s+/g, ' ').trim()
  return combined.length > 140 ? `${combined.slice(0, 137)}…` : combined
}

export function buildBlocksFromImport(
  result: CvImportResult,
  options: CvImportApplyOptions,
): BlockState[] {
  const primary = normalizeHex(options.primaryColor) ?? '#1d4ed8'
  const tints = deriveAccentTints(primary)
  const cardBg = result.colors.cardBgColor || '#ffffff'
  const defaultText = result.colors.textColor || '#18181b'
  const defaultMuted = result.colors.mutedColor || '#52525b'
  const targetLocale = options.targetLocale ?? 'both'
  const MAX_NODES = 220

  const selected = result.sections.filter((sec) => options.includeSectionIds.has(sec.id))
  const blocks: BlockState[] = []
  const usedAnchors = new Set<string>()

  function nextAnchor(title: string): string | undefined {
    const base = slugifyAnchor(title)
    if (!base) return undefined
    let candidate = base
    for (let i = 2; usedAnchors.has(candidate) && i < 50; i++) {
      candidate = `${base}-${i}`
    }
    usedAnchors.add(candidate)
    return candidate
  }

  function makeContent(raw: string): { contentVi: string; contentEn: string } {
    const safe = clampContent(raw)
    if (targetLocale === 'vi') return { contentVi: safe, contentEn: safe }
    if (targetLocale === 'en') return { contentVi: safe, contentEn: safe }
    return { contentVi: safe, contentEn: safe }
  }

  const childrenByParent = new Map<string, number>()
  function pushBlock(
    parentId: string | null,
    tag: NodeTag,
    attrs: NodeAttrs,
    content: string,
  ): string {
    if (blocks.length >= MAX_NODES) return ''
    const id = newImportedId()
    const key = parentId ?? '__ROOT__'
    const sortOrder = childrenByParent.get(key) ?? 0
    childrenByParent.set(key, sortOrder + 1)
    const { contentVi, contentEn } = makeContent(content)
    blocks.push({
      id,
      parentId,
      tag,
      sortOrder,
      attrs,
      contentVi,
      contentEn,
    })
    return id
  }

  function renderSectionItemsInto(
    parentId: string,
    section: ImportedSectionPreview,
    isDarkSurface: boolean,
  ) {
    const headingColor = isDarkSurface ? '#ffffff' : defaultText
    const bodyColor = isDarkSurface ? '#e4e4e7' : defaultMuted
    const accentHeadingColor = isDarkSurface ? mixHex(primary, '#ffffff', 0.45) : tints.darkText

    // Limit total items if approaching node cap
    for (const item of section.items) {
      if (blocks.length >= MAX_NODES - 4) break

      if (item.type === 'heading') {
        const fontSize: NodeAttrs['fontSize'] =
          item.level === 'h1' ? '3xl' : item.level === 'h2' ? 'xl' : 'base'
        pushBlock(
          parentId,
          'heading',
          {
            level: item.level,
            fontSize,
            textColor: item.accent ? accentHeadingColor : headingColor,
          },
          escapeHtml(item.text),
        )
      } else if (item.type === 'text') {
        pushBlock(
          parentId,
          'text',
          { fontSize: 'sm', textColor: bodyColor },
          item.html,
        )
      } else if (item.type === 'list') {
        const cleaned = item.items.map((line) => line.trim()).filter(Boolean)
        if (!cleaned.length) continue
        const html = `<ul>${cleaned.map((li) => `<li>${escapeHtml(li)}</li>`).join('')}</ul>`
        pushBlock(
          parentId,
          'list',
          { fontSize: 'sm', textColor: bodyColor },
          html,
        )
      } else if (item.type === 'badges') {
        const tokens = item.items.map((t) => t.trim()).filter(Boolean).slice(0, 18)
        if (!tokens.length) continue
        const groupId = pushBlock(parentId, 'badge-group', { gap: 2 }, '')
        if (!groupId) break
        for (const token of tokens) {
          if (blocks.length >= MAX_NODES - 1) break
          pushBlock(
            groupId,
            'badge',
            isDarkSurface
              ? {
                  mono: true,
                  bgColor: 'rgba(255,255,255,0.12)',
                  textColor: '#ffffff',
                  borderColor: 'rgba(255,255,255,0.22)',
                }
              : item.accent
                ? {
                    mono: true,
                    bgColor: tints.softBg,
                    textColor: tints.darkText,
                    borderColor: tints.softBorder,
                  }
                : {
                    mono: true,
                    bgColor: '#fafafa',
                    textColor: '#3f3f46',
                    borderColor: '#e4e4e7',
                  },
            escapeHtml(token),
          )
        }
      } else if (item.type === 'links') {
        const rowId = pushBlock(
          parentId,
          'card',
          {
            bgColor: 'transparent',
            borderColor: 'transparent',
            rounded: 'none',
            padding: 'none',
            stackDirection: 'row',
            stackWrap: true,
            gap: 2,
          },
          '',
        )
        if (!rowId) break
        for (const link of item.items.slice(0, 6)) {
          if (blocks.length >= MAX_NODES - 1) break
          pushBlock(
            rowId,
            'link-button',
            {
              href: link.href,
              icon: link.icon || 'external-link',
              iconSize: 14,
              rounded: 'lg',
              target: link.href.startsWith('http') ? '_blank' : undefined,
              bgColor: isDarkSurface ? '#ffffff' : tints.primary,
              textColor: isDarkSurface ? '#18181b' : isDarkColor(tints.primary) ? '#ffffff' : '#18181b',
            },
            escapeHtml(link.label),
          )
        }
      } else if (item.type === 'image') {
        pushBlock(
          parentId,
          'image',
          {
            src: item.src,
            alt: item.alt || 'Avatar',
            rounded: '2xl',
            width: '120px',
          },
          '',
        )
      }
    }
  }

  function buildSectionCard(
    parentId: string,
    section: ImportedSectionPreview,
    isSidebar = false,
  ) {
    const customSidebarBg = isSidebar ? normalizeHex(options.sidebarBgColor) : null
    const isDarkSurface = customSidebarBg ? isDarkColor(customSidebarBg) : false
    const bgColor = customSidebarBg || cardBg
    const borderColor = customSidebarBg
      ? mixHex(customSidebarBg, isDarkSurface ? '#ffffff' : '#000000', 0.85)
      : '#e4e4e7'

    const cardId = pushBlock(
      parentId,
      'card',
      {
        bgColor,
        borderColor,
        rounded: '2xl',
        padding: section.kind === 'hero' ? 'lg' : 'md',
        gap: 3,
      },
      '',
    )
    if (!cardId) return

    const hasOwnTitleHeading = section.items.some(
      (item) => item.type === 'heading' && (item.level === 'h1' || item.level === 'h2'),
    )
    if (section.title && section.kind !== 'hero' && !hasOwnTitleHeading) {
      pushBlock(
        cardId,
        'heading',
        {
          level: 'h2',
          fontSize: 'lg',
          textColor: isDarkSurface ? '#ffffff' : tints.darkText,
        },
        escapeHtml(section.title),
      )
    }
    renderSectionItemsInto(cardId, section, isDarkSurface)
  }

  const fullSections = selected.filter((s) => s.column === 'full')
  const leftSections = selected.filter((s) => s.column === 'left')
  const rightSections = selected.filter((s) => s.column === 'right')

  const heroSections = fullSections.filter((s) => s.kind === 'hero')
  const otherFullSections = fullSections.filter((s) => s.kind !== 'hero')

  for (const sec of heroSections) {
    if (blocks.length >= MAX_NODES - 4) break
    const secId = pushBlock(
      null,
      'section',
      {
        padding: 'none',
        bgColor: 'transparent',
        canvasLabel: sec.title,
      },
      '',
    )
    if (secId) buildSectionCard(secId, sec, false)
  }

  if (result.layout === 'two-column' && leftSections.length && rightSections.length) {
    const colWidths = result.colWidths ?? [34, 66]
    const gridSecId = pushBlock(
      null,
      'section',
      {
        padding: 'none',
        bgColor: 'transparent',
        canvasLabel: 'Bố cục CV 2 cột',
      },
      '',
    )
    if (gridSecId) {
      const gridId = pushBlock(
        gridSecId,
        'grid',
        { cols: 2, gap: 4, colWidths: [colWidths[0], colWidths[1]] },
        '',
      )
      if (gridId) {
        const sidebarBg = normalizeHex(options.sidebarBgColor)
        const sidebarDark = sidebarBg ? isDarkColor(sidebarBg) : false
        const leftColId = pushBlock(
          gridId,
          'card',
          {
            bgColor: sidebarBg || cardBg,
            borderColor: sidebarBg ? 'transparent' : '#e4e4e7',
            rounded: '2xl',
            padding: 'md',
            gap: 4,
          },
          '',
        )
        if (leftColId) {
          for (const sec of leftSections) {
            if (blocks.length >= MAX_NODES - 4) break
            const anchor = nextAnchor(sec.title)
            if (sec.title) {
              pushBlock(
                leftColId,
                'heading',
                {
                  level: 'h2',
                  fontSize: 'lg',
                  textColor: sidebarDark ? '#ffffff' : tints.darkText,
                  ...(anchor ? { anchor, navLabel: sec.title.slice(0, 32) } : {}),
                },
                escapeHtml(sec.title),
              )
            }
            renderSectionItemsInto(leftColId, sec, sidebarDark)
          }
        }

        const rightColId = pushBlock(
          gridId,
          'card',
          {
            bgColor: 'transparent',
            borderColor: 'transparent',
            rounded: 'none',
            padding: 'none',
            gap: 4,
          },
          '',
        )
        if (rightColId) {
          for (const sec of rightSections) {
            if (blocks.length >= MAX_NODES - 4) break
            buildSectionCard(rightColId, sec, false)
          }
        }
      }
    }
  } else {
    for (const sec of [...leftSections, ...rightSections]) {
      if (blocks.length >= MAX_NODES - 4) break
      const anchor = nextAnchor(sec.title)
      const secId = pushBlock(
        null,
        'section',
        {
          padding: 'none',
          bgColor: 'transparent',
          canvasLabel: sec.title,
          ...(anchor ? { anchor, navLabel: sec.title.slice(0, 32) } : {}),
        },
        '',
      )
      if (secId) buildSectionCard(secId, sec, false)
    }
  }

  for (const sec of otherFullSections) {
    if (blocks.length >= MAX_NODES - 4) break
    const anchor = nextAnchor(sec.title)
    const secId = pushBlock(
      null,
      'section',
      {
        padding: 'none',
        bgColor: 'transparent',
        canvasLabel: sec.title,
        ...(anchor ? { anchor, navLabel: sec.title.slice(0, 32) } : {}),
      },
      '',
    )
    if (secId) buildSectionCard(secId, sec, false)
  }

  return blocks
}
