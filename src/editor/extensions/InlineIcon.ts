import { mergeAttributes, Node } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import InlineIconView from '@/editor/views/InlineIconView.vue'
import { mapFontAwesomeClassesToIconName } from '@/utils/iconLoader'

export interface InlineIconAttrs {
  name: string
  size: string
  color: string
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    inlineIcon: {
      insertInlineIcon: (attrs: Partial<InlineIconAttrs>) => ReturnType
    }
  }
}

export const InlineIcon = Node.create({
  name: 'inlineIcon',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  priority: 1000,

  addAttributes() {
    return {
      name: {
        default: 'star',
        parseHTML: (el) => el.getAttribute('data-inline-icon') || 'star',
        renderHTML: (attrs) => ({ 'data-inline-icon': attrs.name || 'star' }),
      },
      size: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-size') || '',
        renderHTML: (attrs) => (attrs.size ? { 'data-size': attrs.size } : {}),
      },
      color: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-color') || '',
        renderHTML: (attrs) => (attrs.color ? { 'data-color': attrs.color } : {}),
      },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-inline-icon]',
        getAttrs: (el) => {
          const name = (el as HTMLElement).getAttribute('data-inline-icon')?.trim()
          if (!name) return false
          return {
            name,
            size: (el as HTMLElement).getAttribute('data-size') || '',
            color: (el as HTMLElement).getAttribute('data-color') || '',
          }
        },
      },
      {
        tag: 'i[class*="fa-"]',
        getAttrs: (el) => {
          const mapped = mapFontAwesomeClassesToIconName((el as HTMLElement).getAttribute('class') || '')
          return mapped ? { name: mapped } : false
        },
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'cv-inline-icon' })]
  },

  addCommands() {
    return {
      insertInlineIcon:
        (attrs) =>
        ({ chain }) =>
          chain().insertContent({ type: this.name, attrs }).run(),
    }
  },

  addNodeView() {
    return VueNodeViewRenderer(InlineIconView)
  },
})
