const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

const PREFIX_RE = /^[a-z0-9][a-z0-9-]{0,62}$/
const NAME_RE = /^[a-z0-9][a-z0-9-]{0,94}$/
const STORAGE_PREFIX = 'cv-icon-svg-v1:'

const FA_MODIFIER_EXACT = new Set([
  'fa',
  'fas',
  'far',
  'fab',
  'fal',
  'fat',
  'fad',
  'fa-solid',
  'fa-regular',
  'fa-brands',
  'fa-light',
  'fa-thin',
  'fa-duotone',
  'fa-sharp',
  'fa-fw',
  'fa-spin',
  'fa-pulse',
  'fa-spin-pulse',
  'fa-spin-reverse',
  'fa-beat',
  'fa-beat-fade',
  'fa-bounce',
  'fa-fade',
  'fa-flip',
  'fa-shake',
  'fa-border',
  'fa-pull-left',
  'fa-pull-right',
  'fa-inverse',
  'fa-li',
  'fa-ul',
  'fa-stack',
  'fa-stack-1x',
  'fa-stack-2x',
  'fa-xs',
  'fa-sm',
  'fa-lg',
  'fa-xl',
  'fa-2xs',
  'fa-2xl',
  'fa-10x',
])

const FA_MODIFIER_RE = /^fa-(?:[1-9]x|rotate-\d+|rotate-by|flip-(?:horizontal|vertical|both))$/

export interface QuickIconItem {
  name: string
  label: string
}

export const QUICK_CV_ICONS: QuickIconItem[] = [
  { name: 'mail', label: 'Email' },
  { name: 'phone', label: 'Phone' },
  { name: 'github', label: 'GitHub' },
  { name: 'linkedin', label: 'LinkedIn' },
  { name: 'map-pin', label: 'Location' },
  { name: 'globe', label: 'Website' },
  { name: 'code', label: 'Code' },
  { name: 'briefcase', label: 'Work' },
  { name: 'graduation-cap', label: 'Education' },
  { name: 'award', label: 'Award' },
  { name: 'calendar', label: 'Date' },
  { name: 'link', label: 'Link' },
  { name: 'database', label: 'Database' },
  { name: 'layers', label: 'Stack' },
  { name: 'star', label: 'Star' },
  { name: 'user', label: 'Profile' },
  { name: 'fa6-regular:envelope', label: 'FA Envelope' },
  { name: 'fa6-brands:github', label: 'FA GitHub' },
  { name: 'fa6-solid:phone', label: 'FA Phone' },
  { name: 'fa6-solid:location-pin', label: 'FA Pin' },
  { name: 'simple-icons:laravel', label: 'Laravel' },
  { name: 'simple-icons:vuedotjs', label: 'Vue.js' },
  { name: 'simple-icons:react', label: 'React' },
  { name: 'simple-icons:springboot', label: 'Spring Boot' },
  { name: 'simple-icons:docker', label: 'Docker' },
]

export function mapFontAwesomeClassesToIconName(className: string): string | null {
  if (!className) return null
  const tokens = className
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  if (!tokens.length) return null

  const hasFaStyle = tokens.some(
    (t) => t === 'fa' || t === 'fas' || t === 'far' || t === 'fab' || t.startsWith('fa-'),
  )
  if (!hasFaStyle) return null

  let prefix = 'fa6-solid'
  if (tokens.includes('fa-brands') || tokens.includes('fab')) {
    prefix = 'fa6-brands'
  } else if (tokens.includes('fa-regular') || tokens.includes('far')) {
    prefix = 'fa6-regular'
  }

  for (const token of tokens) {
    if (!token.startsWith('fa-')) continue
    if (FA_MODIFIER_EXACT.has(token) || FA_MODIFIER_RE.test(token)) continue
    const iconName = token.slice(3)
    if (NAME_RE.test(iconName)) {
      return `${prefix}:${iconName}`
    }
  }
  return null
}

export function parseRemoteIconName(raw: string): { prefix: string; iconName: string } | null {
  if (!raw) return null
  const clean = raw.trim().toLowerCase()
  const idx = clean.indexOf(':')
  if (idx <= 0 || idx >= clean.length - 1) return null
  const prefix = clean.slice(0, idx)
  const iconName = clean.slice(idx + 1)
  if (!PREFIX_RE.test(prefix) || !NAME_RE.test(iconName)) return null
  return { prefix, iconName }
}

export function getRemoteIconUrl(raw: string): string | null {
  const parsed = parseRemoteIconName(raw)
  if (!parsed) return null
  return `${API_BASE}/api/public/icons/${parsed.prefix}/${parsed.iconName}`
}

const memoryCache = new Map<string, string | null>()
const inFlight = new Map<string, Promise<string | null>>()

const SVG_ALLOWED_TAGS = new Set([
  'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'defs', 'clippath', 'title',
])
const SVG_SHAPE_TAGS = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon'])
const SVG_ALLOWED_ROOT_ATTRS = new Set([
  'viewbox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'preserveaspectratio',
])
const SVG_ALLOWED_CHILD_ATTRS = new Set([
  'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'width', 'height', 'points', 'fill', 'fill-rule', 'fill-opacity',
  'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity',
  'opacity', 'transform', 'clip-rule',
])
const SVG_UNSAFE_VAL_RE = /(?:javascript:|url\s*\(|expression\s*\(|<)/i

export function sanitizeClientSvg(rawSvg: string): string | null {
  if (!rawSvg || rawSvg.length > 64 * 1024) return null
  const trimmed = rawSvg.trim()
  if (!trimmed.toLowerCase().includes('<svg')) return null
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    return null
  }

  const doc = new DOMParser().parseFromString(trimmed, 'image/svg+xml')
  if (doc.querySelector('parsererror')) return null
  const root = doc.documentElement
  if (!root || root.tagName.toLowerCase() !== 'svg') return null

  function cleanElement(el: Element, isRoot: boolean) {
    const allowedAttrs = isRoot ? SVG_ALLOWED_ROOT_ATTRS : SVG_ALLOWED_CHILD_ATTRS
    for (const attr of [...el.attributes]) {
      const lower = attr.name.toLowerCase()
      if (!allowedAttrs.has(lower) || SVG_UNSAFE_VAL_RE.test(attr.value)) {
        el.removeAttribute(attr.name)
      }
    }
    for (const child of [...el.childNodes]) {
      if (child.nodeType === 1) {
        const childEl = child as Element
        const tag = childEl.tagName.toLowerCase()
        if (!SVG_ALLOWED_TAGS.has(tag) || tag === 'svg') {
          childEl.remove()
        } else {
          cleanElement(childEl, false)
        }
      } else if (child.nodeType === 8) {
        child.remove()
      }
    }
  }

  cleanElement(root, true)

  const hasShape = [...root.querySelectorAll('*')].some((el) => SVG_SHAPE_TAGS.has(el.tagName.toLowerCase()))
  if (!hasShape) return null

  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  root.setAttribute('width', '1em')
  root.setAttribute('height', '1em')
  root.setAttribute('aria-hidden', 'true')

  return new XMLSerializer().serializeToString(root)
}

function readLocalCache(key: string): string | null {
  if (typeof window === 'undefined') return null
  try {
    const val = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`)
    return val ? sanitizeClientSvg(val) : null
  } catch {
    return null
  }
}

function writeLocalCache(key: string, svg: string) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, svg)
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchRemoteIconSvg(rawName: string): Promise<string | null> {
  const parsed = parseRemoteIconName(rawName)
  if (!parsed) return null
  const key = `${parsed.prefix}:${parsed.iconName}`

  if (memoryCache.has(key)) {
    return memoryCache.get(key) ?? null
  }

  const stored = readLocalCache(key)
  if (stored) {
    memoryCache.set(key, stored)
    return stored
  }

  const pending = inFlight.get(key)
  if (pending) return pending

  const url = `${API_BASE}/api/public/icons/${parsed.prefix}/${parsed.iconName}`
  const promise = (async () => {
    try {
      const res = await fetch(url, { headers: { Accept: 'image/svg+xml' } })
      if (!res.ok) {
        memoryCache.set(key, null)
        return null
      }
      const text = await res.text()
      const cleanSvg = sanitizeClientSvg(text)
      if (!cleanSvg) {
        memoryCache.set(key, null)
        return null
      }
      memoryCache.set(key, cleanSvg)
      writeLocalCache(key, cleanSvg)
      return cleanSvg
    } catch {
      return null
    } finally {
      inFlight.delete(key)
    }
  })()

  inFlight.set(key, promise)
  return promise
}

export async function searchRemoteIcons(query: string, limit = 24): Promise<string[]> {
  const clean = query.trim()
  if (clean.length < 2) return []
  const params = new URLSearchParams({
    q: clean,
    limit: String(Math.max(1, Math.min(48, limit))),
  })
  try {
    const res = await fetch(`${API_BASE}/api/public/icons/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return []
    const data = (await res.json()) as { icons?: unknown }
    if (!Array.isArray(data.icons)) return []
    return data.icons.filter((item): item is string => typeof item === 'string' && !!parseRemoteIconName(item))
  } catch {
    return []
  }
}
