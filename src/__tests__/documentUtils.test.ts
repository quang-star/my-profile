import { describe, expect, it } from 'vitest'
import { htmlToTiptapBlocks, isDocumentTree } from '@/editor/documentUtils'
import { buildTiptapDocFromImport } from '@/utils/cvToTiptap'
import type { ContentNode } from '@/types/node'
import type { CvImportResult } from '@/utils/cvImporter'

describe('documentUtils & cvToTiptap', () => {
  it('detects document node trees', () => {
    const docNodes: ContentNode[] = [
      { id: 'doc-1', parentId: null, tag: 'document', sortOrder: 0, attrs: {}, contentVi: '{}', contentEn: '{}', children: [] },
    ]
    const legacyNodes: ContentNode[] = [
      { id: 'n-1', parentId: null, tag: 'heading', sortOrder: 0, attrs: {}, contentVi: 'Hi', contentEn: 'Hi', children: [] },
    ]
    expect(isDocumentTree(docNodes)).toBe(true)
    expect(isDocumentTree(legacyNodes)).toBe(false)
  })

  it('converts HTML paragraphs, inline marks, safe links, and lists into Tiptap JSON', () => {
    const blocks = htmlToTiptapBlocks(
      '<p>Hello <strong>World</strong> <em>italic</em> <u>u</u> <a href="https://example.com">site</a> <a href="javascript:alert(1)">bad</a></p><ul><li>First</li><li>Second</li></ul>',
    )
    expect(blocks).toHaveLength(2)
    expect(blocks[0]?.type).toBe('paragraph')
    const inline = blocks[0]?.content ?? []
    expect(inline.some((n) => n.text === 'World' && n.marks?.some((m) => m.type === 'bold'))).toBe(true)
    expect(inline.some((n) => n.text === 'italic' && n.marks?.some((m) => m.type === 'italic'))).toBe(true)
    expect(inline.some((n) => n.text === 'u' && n.marks?.some((m) => m.type === 'underline'))).toBe(true)
    expect(
      inline.some((n) => n.text === 'site' && n.marks?.some((m) => m.type === 'link' && m.attrs?.href === 'https://example.com')),
    ).toBe(true)
    expect(inline.some((n) => n.marks?.some((m) => m.type === 'link' && String(m.attrs?.href).includes('javascript:')))).toBe(false)

    expect(blocks[1]?.type).toBe('bulletList')
    expect(blocks[1]?.content).toHaveLength(2)
  })

  it('builds single-column and two-column Tiptap docs from CvImportResult and respects included sections', () => {
    const baseResult: CvImportResult = {
      sourceType: 'html',
      layout: 'two-column',
      colWidths: [35, 65],
      colors: {
        primaryColor: '#1d4ed8',
        bgColor: '#ffffff',
        cardBgColor: '#ffffff',
        textColor: '#18181b',
        mutedColor: '#52525b',
        headerBgColor: '#0f172a',
        palette: ['#1d4ed8'],
      },
      sections: [
        {
          id: 'hero',
          title: 'Header',
          kind: 'hero',
          column: 'full',
          included: true,
          items: [{ type: 'heading', level: 'h1', text: 'Nguyen Van A' }],
          previewText: 'Nguyen Van A',
        },
        {
          id: 'skills',
          title: 'Skills',
          kind: 'skills',
          column: 'left',
          included: true,
          items: [{ type: 'badges', items: ['TypeScript', 'Vue 3'] }],
          previewText: 'TypeScript, Vue 3',
        },
        {
          id: 'exp',
          title: 'Experience',
          kind: 'experience',
          column: 'right',
          included: true,
          items: [{ type: 'text', html: '<p>Built scalable web apps</p>' }],
          previewText: 'Built scalable web apps',
        },
        {
          id: 'excluded',
          title: 'Excluded Section',
          kind: 'generic',
          column: 'full',
          included: true,
          items: [{ type: 'text', html: '<p>Should not appear</p>' }],
          previewText: 'Should not appear',
        },
      ],
      warnings: [],
    }

    const twoColDoc = buildTiptapDocFromImport(baseResult, {
      primaryColor: '#1d4ed8',
      bgColor: '#ffffff',
      includeSectionIds: new Set(['hero', 'skills', 'exp']),
    })
    expect(twoColDoc.type).toBe('doc')
    expect(twoColDoc.content?.[0]?.type).toBe('boxBlock')
    const cols = twoColDoc.content?.find((n) => n.type === 'columnsBlock')
    expect(cols).toBeDefined()
    expect(cols?.attrs?.widths).toEqual([35, 65])
    expect(JSON.stringify(twoColDoc)).not.toContain('Should not appear')

    const singleColDoc = buildTiptapDocFromImport(
      { ...baseResult, layout: 'single-column' },
      {
        primaryColor: '#1d4ed8',
        bgColor: '#ffffff',
        includeSectionIds: new Set(['hero', 'skills', 'exp']),
      },
    )
    expect(singleColDoc.content?.some((n) => n.type === 'columnsBlock')).toBe(false)
    expect(JSON.stringify(singleColDoc)).toContain('TypeScript')
    expect(JSON.stringify(singleColDoc)).toContain('Built scalable web apps')
  })
})
