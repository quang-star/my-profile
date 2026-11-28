const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'STRIKE',
  'CODE',
  'SPAN',
  'MARK',
  'A',
  'UL',
  'OL',
  'LI',
])

const DROP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'SVG',
  'MATH',
  'NOSCRIPT',
  'TEMPLATE',
])

const ALLOWED_ATTRS = new Set(['style', 'href', 'target', 'rel', 'class', 'data-color', 'data-tag'])
const ALLOWED_TAG_COLORS = new Set(['blue', 'emerald', 'indigo', 'amber', 'sky', 'rose', 'slate'])

const BASIC_COLOR_KEYWORDS = new Set([
  'transparent',
  'inherit',
  'currentcolor',
  'black',
  'white',
  'red',
  'green',
  'blue',
  'yellow',
  'orange',
  'purple',
  'pink',
  'gray',
  'grey',
  'silver',
  'maroon',
  'olive',
  'lime',
  'aqua',
  'cyan',
  'teal',
  'navy',
  'fuchsia',
  'magenta',
  'brown',
  'gold',
  'coral',
  'indigo',
  'violet',
  'crimson',
  'salmon',
  'khaki',
  'plum',
  'orchid',
  'tan',
  'beige',
  'ivory',
  'linen',
  'wheat',
  'azure',
  'lavender',
  'turquoise',
])

function isSafeColorValue(rawValue: string): boolean {
  const val = rawValue.trim().toLowerCase()
  if (!val) return false
  if (BASIC_COLOR_KEYWORDS.has(val)) return true
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(val)) return true

  const rgbMatch = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(val)
  if (rgbMatch) {
    return Number(rgbMatch[1]) <= 255 && Number(rgbMatch[2]) <= 255 && Number(rgbMatch[3]) <= 255
  }

  const rgbaMatch = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0|1|0?\.\d+|1\.0+)\s*\)$/i.exec(val)
  if (rgbaMatch) {
    return Number(rgbaMatch[1]) <= 255 && Number(rgbaMatch[2]) <= 255 && Number(rgbaMatch[3]) <= 255
  }

  return false
}

function sanitizeStyleAttribute(rawStyle: string): string | null {
  const declarations = new Map<string, string>()
  for (const part of rawStyle.split(';')) {
    const colonIdx = part.indexOf(':')
    if (colonIdx <= 0) continue
    const prop = part.slice(0, colonIdx).trim().toLowerCase()
    const val = part.slice(colonIdx + 1).trim()
    if ((prop === 'color' || prop === 'background-color') && isSafeColorValue(val)) {
      declarations.set(prop, val)
    }
  }
  if (!declarations.size) return null
  return Array.from(declarations.entries())
    .map(([prop, val]) => `${prop}: ${val}`)
    .join('; ')
}

function isSafeHref(rawHref: string): boolean {
  const trimmed = rawHref.trim()
  if (!trimmed) return false
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false
  return /^(https?:\/\/|mailto:|tel:|#|\/(?!\/))/i.test(trimmed)
}

export function sanitizeRichHtml(raw: string): string {
  if (!raw) return ''
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return raw
  }

  const doc = new DOMParser().parseFromString(raw, 'text/html')

  function cleanNode(node: Node): void {
    const children = Array.from(node.childNodes)
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement

        if (DROP_TAGS.has(el.tagName)) {
          node.removeChild(el)
          continue
        }

        if (!ALLOWED_TAGS.has(el.tagName)) {
          cleanNode(el)
          const frag = doc.createDocumentFragment()
          while (el.firstChild) {
            frag.appendChild(el.firstChild)
          }
          node.replaceChild(frag, el)
          continue
        }

        // Filter unknown attributes
        for (const attr of Array.from(el.attributes)) {
          if (!ALLOWED_ATTRS.has(attr.name.toLowerCase())) {
            el.removeAttribute(attr.name)
          }
        }

        // Sanitize style attribute
        if (el.hasAttribute('style')) {
          const safeStyle = sanitizeStyleAttribute(el.getAttribute('style') || '')
          if (safeStyle) {
            el.setAttribute('style', safeStyle)
          } else {
            el.removeAttribute('style')
          }
        }

        // Sanitize class attribute (only 'inline-tag' allowed)
        if (el.hasAttribute('class')) {
          const classes = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean)
          if (classes.includes('inline-tag')) {
            el.setAttribute('class', 'inline-tag')
          } else {
            el.removeAttribute('class')
          }
        }

        // Sanitize data-color
        if (el.hasAttribute('data-color')) {
          const color = el.getAttribute('data-color') || ''
          if (!ALLOWED_TAG_COLORS.has(color)) {
            el.removeAttribute('data-color')
          }
        }

        // Sanitize anchor attributes
        if (el.tagName === 'A') {
          const href = el.getAttribute('href') || ''
          if (!isSafeHref(href)) {
            el.removeAttribute('href')
          } else {
            el.setAttribute('href', href.trim())
          }
          const target = el.getAttribute('target')
          if (target === '_blank') {
            el.setAttribute('rel', 'noopener noreferrer')
          } else if (target === '_self') {
            el.removeAttribute('rel')
          } else {
            el.removeAttribute('target')
            el.removeAttribute('rel')
          }
        } else {
          el.removeAttribute('href')
          el.removeAttribute('target')
          el.removeAttribute('rel')
        }

        cleanNode(el)
      } else if (child.nodeType === Node.COMMENT_NODE) {
        node.removeChild(child)
      }
    }
  }

  cleanNode(doc.body)
  return doc.body.innerHTML
}
