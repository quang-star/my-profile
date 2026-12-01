import { describe, expect, it } from 'vitest'
import { htmlToTiptapBlocks } from '@/editor/documentUtils'
import {
  mapFontAwesomeClassesToIconName,
  parseRemoteIconName,
  sanitizeClientSvg,
} from '@/utils/iconLoader'

describe('inlineIcon helpers & HTML import', () => {
  it('maps Font Awesome classes to Iconify fa6 names and ignores modifiers', () => {
    expect(mapFontAwesomeClassesToIconName('fa-regular fa-envelope')).toBe('fa6-regular:envelope')
    expect(mapFontAwesomeClassesToIconName('fa-brands fa-github')).toBe('fa6-brands:github')
    expect(mapFontAwesomeClassesToIconName('fa-solid fa-phone fa-fw')).toBe('fa6-solid:phone')
    expect(mapFontAwesomeClassesToIconName('fa-solid fa-location-pin fa-lg')).toBe('fa6-solid:location-pin')
    expect(mapFontAwesomeClassesToIconName('fas fa-star fa-spin')).toBe('fa6-solid:star')
    expect(mapFontAwesomeClassesToIconName('text-zinc-500 font-mono')).toBeNull()
  })

  it('validates remote icon identifiers safely', () => {
    expect(parseRemoteIconName('fa6-brands:github')).toEqual({ prefix: 'fa6-brands', iconName: 'github' })
    expect(parseRemoteIconName('simple-icons:vuedotjs')).toEqual({ prefix: 'simple-icons', iconName: 'vuedotjs' })
    expect(parseRemoteIconName('../etc:passwd')).toBeNull()
    expect(parseRemoteIconName('github')).toBeNull()
    expect(parseRemoteIconName('fa6-brands:bad/name')).toBeNull()
  })

  it('converts data-inline-icon and Font Awesome <i> tags into Tiptap inlineIcon nodes', () => {
    const blocks = htmlToTiptapBlocks(
      '<p><a href="mailto:test@example.com"><span data-inline-icon="fa6-regular:envelope"></span> test@example.com</a> · <i class="fa-brands fa-github"></i> repo</p>',
    )
    expect(blocks).toHaveLength(1)
    const inline = blocks[0]?.content ?? []
    const envIcon = inline.find((n) => n.type === 'inlineIcon' && n.attrs?.name === 'fa6-regular:envelope')
    const ghIcon = inline.find((n) => n.type === 'inlineIcon' && n.attrs?.name === 'fa6-brands:github')

    expect(envIcon).toBeDefined()
    expect(envIcon?.marks?.some((m) => m.type === 'link' && m.attrs?.href === 'mailto:test@example.com')).toBe(true)
    expect(ghIcon).toBeDefined()
  })

  it('sanitizes untrusted SVG payloads at client layer', () => {
    const dirty =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" onclick="alert(1)" style="fill:url(http://evil)">'
      + '<script>alert(1)</script><foreignObject><div>x</div></foreignObject><use href="#x"/>'
      + '<path d="M1 1h10v10z" fill="currentColor" onmouseover="evil()"/>'
      + '</svg>'

    const clean = sanitizeClientSvg(dirty)
    expect(clean).not.toBeNull()
    expect(clean).not.toContain('<script')
    expect(clean).not.toContain('onclick')
    expect(clean).not.toContain('onmouseover')
    expect(clean).not.toContain('foreignObject')
    expect(clean).not.toContain('<use')
    expect(clean).not.toContain('url(')
    expect(clean).toContain('width="1em"')
    expect(clean).toContain('d="M1 1h10v10z"')

    expect(sanitizeClientSvg('<svg viewBox="0 0 24 24"><g></g></svg>')).toBeNull()
  })
})
